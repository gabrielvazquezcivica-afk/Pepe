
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

// 📲 consola
const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
})

const question = (text) => new Promise(resolve => rl.question(text, resolve))

export async function connect() {

    console.clear()

    console.log(
        chalk.greenBright.bold(`
██████╗ ███████╗██████╗ ███████╗
██╔══██╗██╔════╝██╔══██╗██╔════╝
██████╔╝█████╗  ██████╔╝█████╗
██╔═══╝ ██╔══╝  ██╔═══╝ ██╔══╝
██║     ███████╗██║     ███████╗
╚══════╝ ╚══════╝╚══════╝ ╚══════╝
        `)
    )

    console.log(chalk.greenBright('\n🐸 Conexión PEPE BOT\n'))

    const sessionExists = fs.existsSync('./session')

    const { state, saveCreds } = await useMultiFileAuthState('./session')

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

    // 🔐 LOGIN
    if (!sessionExists) {

        console.log(chalk.cyan('\n¿CÓMO QUIERES INICIAR SESIÓN?\n'))
        console.log('1. Código de vinculación')
        console.log('2. Código QR\n')

        const option = await question('Selecciona (1 o 2): ')

        // 🔑 CÓDIGO
        if (option === '1') {

            let number = await question(
                '\n📱 Ingresa tu número (ej: 521234567890): '
            )

            number = number.replace(/\D/g, '')

            setTimeout(async () => {
                try {

                    console.log(
                        chalk.yellow('\n🔄 Solicitando código de vinculación...\n')
                    )

                    const code = await sock.requestPairingCode(number)

                    console.log(
                        chalk.green(`\n🔑 Código de vinculación: ${code}\n`)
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
                        chalk.yellow('Código HTTP:'),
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

        // 📲 QR
        if (option === '2') {

            sock.ev.on('connection.update', ({ qr }) => {

                if (qr) {

                    console.log(chalk.green('\n📲 Escanea este QR:\n'))

                    qrcode.generate(qr, { small: true })
                }
            })
        }

    } else {

        console.log(
            chalk.green(
                '\n🔐 Sesión detectada, conectando automáticamente...\n'
            )
        )
    }

    // 📡 conexión
    sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {

        if (connection === 'open') {

            console.log(chalk.green('\n✅ PEPE BOT CONECTADO\n'))

            rl.close()
        }

        if (connection === 'close') {

            const reason = lastDisconnect?.error?.output?.statusCode

            console.log(
                chalk.red(`❌ Conexión cerrada (${reason})`)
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

    // 💾 guardar sesión
    sock.ev.on('creds.update', saveCreds)

    return sock
}
