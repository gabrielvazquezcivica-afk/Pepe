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

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
})

const question = (text) =>
    new Promise(resolve => rl.question(text, resolve))

const SESSION_DIR = './session'
let firstConnection = true

export async function connect() {
    console.clear()

    console.log(chalk.greenBright.bold(`
██████╗ ███████╗██████╗ ███████╗
██╔══██╗██╔════╝██╔══██╗██╔════╝
██████╔╝█████╗  ██████╔╝█████╗
██╔═══╝ ██╔══╝  ██╔═══╝ ██╔══╝
██║     ███████╗██║     ███████╗
╚══════╝ ╚══════╝╚══════╝╚══════╝
    `))

    console.log(chalk.greenBright('\n🐸 Conexión PEPE BOT\n'))

    const sessionExists = fs.existsSync(`${SESSION_DIR}/creds.json`)

    const { state, saveCreds } =
        await useMultiFileAuthState(SESSION_DIR)

    const { version } = await fetchLatestBaileysVersion()

    const logger = pino({ level: 'silent' })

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

    sock.ev.on('creds.update', saveCreds)

    // Menú solamente durante el primer inicio sin sesión
    if (firstConnection && !sessionExists) {
        firstConnection = false

        console.log(chalk.cyan('\n¿CÓMO QUIERES INICIAR SESIÓN?\n'))
        console.log('1. Código de vinculación')
        console.log('2. Código QR\n')

        const option = await question('Selecciona (1 o 2): ')

        if (option === '1') {
            let number = await question(
                '\n📱 Ingresa tu número (ej: 521234567890): '
            )

            number = number.replace(/\D/g, '')

            if (!number) {
                console.log(chalk.red('Número inválido.'))
                return sock
            }

            setTimeout(async () => {
                try {
                    console.log(chalk.yellow(
                        '\n🔄 Solicitando código de vinculación...\n'
                    ))

                    const code = await sock.requestPairingCode(number)

                    console.log(chalk.green(
                        `\n🔑 Código de vinculación: ${code}\n`
                    ))

                } catch (err) {
                    console.log(chalk.red('\n❌ ERROR GENERANDO CÓDIGO'))
                    console.log(chalk.yellow('Mensaje:'), err?.message)
                    console.log(chalk.yellow('Código HTTP:'), err?.output?.statusCode)
                    console.log(chalk.yellow('Detalles:'), err?.output)
                    console.log(chalk.gray('Stack:'), err?.stack)
                }
            }, 5000)
        }

        if (option === '2') {
            sock.ev.on('connection.update', ({ qr }) => {
                if (qr) {
                    console.log(chalk.green('\n📲 Escanea este QR:\n'))
                    qrcode.generate(qr, { small: true })
                }
            })
        }

        if (option !== '1' && option !== '2') {
            console.log(chalk.red('Opción inválida.'))
        }

    } else {
        firstConnection = false

        console.log(chalk.green(
            '\n🔐 Sesión detectada o reconectando automáticamente...\n'
        ))
    }

    sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
        if (connection === 'open') {
            console.log(chalk.green('\n✅ PEPE BOT CONECTADO\n'))

            if (!rl.closed) rl.close()
        }

        if (connection === 'close') {
            const reason = lastDisconnect?.error?.output?.statusCode

            console.log(chalk.red(
                `❌ Conexión cerrada (${reason ?? 'desconocido'})`
            ))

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

    return sock
}