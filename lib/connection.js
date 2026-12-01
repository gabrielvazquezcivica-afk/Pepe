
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

// 📲 Consola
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
╚═╝     ╚══════╝╚══════╝
        `)
    )

    console.log(chalk.cyanBright('\n🐸 CONEXIÓN PEPE BOT\n'))

    const { state, saveCreds } =
        await useMultiFileAuthState('./session')

    const logger = pino({ level: 'silent' })

    const { version } = await fetchLatestBaileysVersion()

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
    if (!state.creds.registered) {

        console.log(chalk.magentaBright(
            '\n¿CÓMO QUIERES INICIAR SESIÓN?\n'
        ))

        console.log('1. Código de vinculación')
        console.log('2. Código QR\n')

        const option = (
            await question('Selecciona (1 o 2): ')
        ).trim()

        // 🔑 CÓDIGO DE VINCULACIÓN
        if (option === '1') {

            const number = (
                await question(
                    '\n📱 Número con código de país, sin + ni espacios: '
                )
            ).replace(/\D/g, '')

            if (!/^\d{8,15}$/.test(number)) {
                throw new Error('Número de teléfono inválido.')
            }

            setTimeout(async () => {

                try {

                    console.log(chalk.yellow(
                        '\n⏳ Solicitando código de vinculación...\n'
                    ))

                    const code = await sock.requestPairingCode(number)

                    console.log(
                        chalk.greenBright(
                            `\n🔑 Código de vinculación: ${code}\n`
                        )
                    )

                    console.log(chalk.cyan(
                        'WhatsApp → Dispositivos vinculados → Vincular dispositivo → Vincular con número de teléfono.'
                    ))

                } catch (err) {

                    console.log(
                        chalk.red('\n❌ Error generando código:'),
                        err?.message || err
                    )

                }

            }, 3000)

        } else if (option === '2') {

            // 📲 CÓDIGO QR
            sock.ev.on('connection.update', ({ qr }) => {

                if (qr) {

                    console.log(chalk.greenBright(
                        '\n📲 ESCANEA ESTE CÓDIGO QR:\n'
                    ))

                    qrcode.generate(qr, { small: true })
                }

            })

        } else {

            rl.close()
            throw new Error('Opción inválida. Selecciona 1 o 2.')

        }

    } else {

        console.log(
            chalk.greenBright(
                '\n🔐 Sesión detectada, conectando automáticamente...\n'
            )
        )

    }

    // 📡 ESTADO DE CONEXIÓN
    sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {

        if (connection === 'open') {

            console.log(chalk.greenBright(
                '\n✅ PEPE BOT CONECTADO\n'
            ))

            if (!rl.closed) rl.close()
        }

        if (connection === 'close') {

            const reason =
                lastDisconnect?.error?.output?.statusCode

            console.log(
                chalk.red(
                    `\n❌ Conexión cerrada. Código: ${reason ?? 'desconocido'}`
                )
            )

            if (reason === 515) {

                console.log(chalk.yellow(
                    'WhatsApp solicita reiniciar la conexión.'
                ))

            } else if (
                reason === DisconnectReason.loggedOut ||
                reason === 401
            ) {

                console.log(chalk.red(
                    'La sesión fue rechazada. Es necesario volver a vincular WhatsApp.'
                ))

            }

        }

    })

    // 💾 GUARDAR SESIÓN
    sock.ev.on('creds.update', saveCreds)

    return sock
}
