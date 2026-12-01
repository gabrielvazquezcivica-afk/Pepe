
import makeWASocket, {
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore
} from '@whiskeysockets/baileys'

import pino from 'pino'
import chalk from 'chalk'
import readline from 'readline'
import qrcode from 'qrcode-terminal'

// 📲 CONSOLA
const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
})

const question = (text) =>
    new Promise(resolve => rl.question(text, resolve))

export async function connect() {
    console.clear()

    let metodoVinculacion = null
    let connectionClosed = false

    console.log(
        chalk.greenBright.bold(`
██████╗ ███████╗██████╗ ███████╗
██╔══██╗██╔════╝██╔══██╗██╔════╝
██████╔╝█████╗  ██████╔╝█████╗
██╔═══╝ ██╔══╝  ██╔═══╝ ██╔══╝
██║     ███████╗██║     ███████╗
╚═╝     ╚══════╝╚═╝     ╚══════╝

          🐸 PEPE BOT
        `)
    )

    console.log(chalk.greenBright('\n⚡ Conexión PEPE BOT\n'))

    const { state, saveCreds } =
        await useMultiFileAuthState('./session')

    const logger = pino({ level: 'silent' })

    const { version } = await fetchLatestBaileysVersion()

    console.log(
        chalk.gray(`🌐 WhatsApp Web: ${version.join('.')}`)
    )

    // 🔌 CREAR SOCKET
    const sock = makeWASocket({
        version,
        logger,
        auth: {
            creds: state.creds,
            keys: makeCacheableSignalKeyStore(
                state.keys,
                logger
            )
        },
        printQRInTerminal: false
    })

    // 💾 GUARDAR CREDENCIALES
    sock.ev.on('creds.update', saveCreds)

    // 📡 ESTADO DE CONEXIÓN
    sock.ev.on('connection.update', ({ connection, qr, lastDisconnect }) => {

        if (connection) {
            console.log(
                chalk.cyan(`📡 Estado de WhatsApp: ${connection}`)
            )
        }

        if (connection === 'open') {
            console.log(
                chalk.greenBright.bold('\n✅ PEPE BOT CONECTADO\n')
            )

            if (rl) rl.close()
        }

        if (connection === 'close') {
            const reason =
                lastDisconnect?.error?.output?.statusCode

            connectionClosed = true

            console.log(
                chalk.red(
                    `\n❌ Conexión cerrada. Código: ${reason ?? 'desconocido'}`
                )
            )

            if (reason === DisconnectReason.loggedOut) {
                console.log(
                    chalk.red('🔐 La sesión fue cerrada. Debes vincular nuevamente.')
                )
            }

            if (reason === 405) {
                console.log(
                    chalk.yellow('⚠️ WhatsApp rechazó el establecimiento de conexión.')
                )
            }
        }

        // 📲 MOSTRAR QR SOLO SI SE ELIGIÓ QR
        if (qr && metodoVinculacion === 'qr') {
            console.log(
                chalk.greenBright('\n📲 ESCANEA ESTE QR:\n')
            )

            qrcode.generate(qr, { small: true })
        }
    })

    // 🔐 VINCULACIÓN
    if (!state.creds.registered) {

        console.log(chalk.cyan('\n¿QUIERES INICIAR SESIÓN?\n'))
        console.log(chalk.white('1. Código de vinculación'))
        console.log(chalk.white('2. Código QR\n'))

        const option = (await question(
            chalk.yellow('Selecciona (1 o 2): ')
        )).trim()

        metodoVinculacion =
            option === '1' ? 'code' :
            option === '2' ? 'qr' : null

        // 🔑 CÓDIGO DE VINCULACIÓN
        if (metodoVinculacion === 'code') {

            const number = (await question(
                chalk.yellow('\n📱 Ingresa tu número (con código de país, sin +): ')
            )).replace(/\D/g, '')

            if (!/^\d{8,15}$/.test(number)) {
                rl.close()
                throw new Error('Número de teléfono inválido')
            }

            await new Promise(resolve => setTimeout(resolve, 3000))

            if (connectionClosed || sock.ws?.readyState !== 1) {
                console.log(
                    chalk.red('\n❌ El socket se cerró antes de solicitar el código.')
                )

                return sock
            }

            try {
                const code = await sock.requestPairingCode(number)

                console.log(
                    chalk.greenBright.bold(
                        `\n🔑 CÓDIGO DE VINCULACIÓN: ${code}\n`
                    )
                )

                console.log(
                    chalk.gray(
                        'WhatsApp → Dispositivos vinculados → Vincular con número de teléfono'
                    )
                )

            } catch (err) {
                console.log(
                    chalk.red('\n❌ Error generando código:'),
                    err?.message || err
                )
            }
        }

        // 📲 QR
        else if (metodoVinculacion === 'qr') {
            console.log(
                chalk.gray('\nEsperando código QR de WhatsApp...\n')
            )
        }

        else {
            rl.close()
            throw new Error('Opción inválida')
        }

    } else {
        console.log(
            chalk.green(
                '\n🔐 Sesión detectada, conectando automáticamente...\n'
            )
        )

        rl.close()
    }

    return sock
}
