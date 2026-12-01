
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
╚══════╝ ╚══════╝╚══════╝╚══════╝
        `)
    )

    console.log(chalk.greenBright('\n🐸 Conexión PEPE BOT\n'))

    // 🔐 DETECTAR SESIÓN
    const sessionExists = fs.existsSync('./session')

    const { state, saveCreds } =
        await useMultiFileAuthState('./session')

    // 📦 VERSIÓN DE WHATSAPP
    const { version } = await fetchLatestBaileysVersion()

    const logger = pino({ level: 'silent' })

    // 📡 CREAR SOCKET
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

    // 🔐 LOGIN
    if (!sessionExists) {

        console.log(chalk.cyan('\n¿CÓMO QUIERES INICIAR SESIÓN?\n'))
        console.log('1. Código de vinculación')
        console.log('2. Código QR\n')

        const option = await question('Selecciona (1 o 2): ')

        // 🔑 CÓDIGO DE VINCULACIÓN
        if (option === '1') {

            let number = await question(
                '\n📱 Ingresa tu número (ej: 521234567890): '
            )

            number = number.replace(/\D/g, '')

            if (!number) {
                console.log(chalk.red('❌ Número inválido'))
            } else {

                setTimeout(async () => {

                    try {

                        console.log(chalk.yellow(
                            '\n🔄 Generando código de vinculación...\n'
                        ))

                        const code =
                            await sock.requestPairingCode(number)

                        console.log(
                            chalk.greenBright(
                                `\n🔑 Código de vinculación: ${code}\n`
                            )
                        )

                    } catch (err) {

                        console.log(
                            chalk.red('\n❌ ERROR GENERANDO CÓDIGO')
                        )

                        console.log(
                            chalk.yellow('Mensaje:'),
                            err?.message
                        )

                        console.log(
                            chalk.yellow('HTTP:'),
                            err?.output?.statusCode
                        )

                        console.log(
                            chalk.yellow('Detalles:'),
                            err?.output
                        )

                        console.log(
                            chalk.gray('Stack:'),
                            err?.stack
                        )
                    }

                }, 3000)
            }
        }

        // 📲 CÓDIGO QR
        if (option === '2') {

            sock.ev.on('connection.update', ({ qr }) => {

                if (qr) {

                    console.log(
                        chalk.green('\n📲 Escanea este QR:\n')
                    )

                    qrcode.generate(qr, { small: true })
                }
            })
        }

        if (option !== '1' && option !== '2') {
            console.log(chalk.red('\n❌ Opción inválida'))
        }

    } else {

        console.log(
            chalk.green(
                '\n🔐 Sesión detectada, conectando automáticamente...\n'
            )
        )
    }

    // 📡 ESTADO DE CONEXIÓN
    sock.ev.on('connection.update', ({
        connection,
        lastDisconnect
    }) => {

        if (connection === 'connecting') {
            console.log(chalk.yellow('🔄 Conectando con WhatsApp...'))
        }

        if (connection === 'open') {

            console.log(
                chalk.greenBright('\n✅ PEPE BOT CONECTADO\n')
            )

            if (!rl.closed) rl.close()
        }

        if (connection === 'close') {

            const reason =
                lastDisconnect?.error?.output?.statusCode

            console.log(
                chalk.red(`❌ Conexión cerrada (${reason ?? 'desconocido'})`)
            )

            console.log(
                chalk.yellow('Mensaje:'),
                lastDisconnect?.error?.message
            )

            console.log(
                chalk.gray('Detalles:'),
                lastDisconnect?.error?.output
            )
        }
    })

    // 💾 GUARDAR CREDENCIALES
    sock.ev.on('creds.update', saveCreds)

    return sock
}
