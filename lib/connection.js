
import makeWASocket, {
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore
} from '@whiskeysockets/baileys'

import pino from 'pino'
import chalk from 'chalk'
import readline from 'readline'
import fs from 'fs'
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

    const sessionExists = fs.existsSync('./session')

    const { state, saveCreds } =
        await useMultiFileAuthState('./session')

    const logger = pino({ level: 'silent' })

    const { version } = await fetchLatestBaileysVersion()

    console.log(
        chalk.gray(`🌐 WhatsApp Web: ${version.join('.')}`)
    )

    // 🔌 CREAR SOCKET ANTES DEL MENÚ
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

    // 🔐 VINCULACIÓN
    if (!sessionExists || !state.creds.registered) {

        console.log(chalk.cyan('\n¿CÓMO QUIERES INICIAR SESIÓN?\n'))
        console.log(chalk.white('1. Código de vinculación'))
        console.log(chalk.white('2. Código QR\n'))

        const option = (await question(
            chalk.yellow('Selecciona (1 o 2): ')
        )).trim()

        // 🔑 CÓDIGO
        if (option === '1') {

            const number = (await question(
                chalk.yellow('\n📱 Ingresa tu número (con código de país, sin +): ')
            )).replace(/\D/g, '')

            if (!/^\d{8,15}$/.test(number)) {
                rl.close()
                throw new Error('Número de teléfono inválido')
            }

            setTimeout(async () => {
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
                        err.message
                    )
                }
            }, 3000)
        }

        // 📲 QR
        else if (option === '2') {

            sock.ev.on('connection.update', ({ qr }) => {
                if (qr) {
                    console.log(
                        chalk.greenBright('\n📲 ESCANEA ESTE QR:\n')
                    )

                    qrcode.generate(qr, { small: true })
                    rl.close()
                }
            })

        } else {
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

    // 📡 ESTADO DE CONEXIÓN
    sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {

        if (connection === 'open') {
            console.log(
                chalk.greenBright.bold('\n✅ PEPE BOT CONECTADO\n')
            )

            rl.close()
        }

        if (connection === 'close') {
            const reason =
                lastDisconnect?.error?.output?.statusCode

            console.log(
                chalk.red(`\n❌ Conexión cerrada (${reason})`)
            )

            if (reason === DisconnectReason.loggedOut) {
                console.log(
                    chalk.red('La sesión fue cerrada. Debes vincular nuevamente.')
                )
            }

            if (reason === 405) {
                console.log(
                    chalk.yellow('WhatsApp rechazó el establecimiento de conexión.')
                )
            }
        }
    })

    return sock
}
