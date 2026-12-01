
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

const sleep = ms =>
    new Promise(resolve => setTimeout(resolve, ms))

export async function connect() {
    try {
        console.clear()

        console.log(chalk.greenBright.bold(`
██████╗ ███████╗██████╗ ███████╗
██╔══██╗██╔════╝██╔══██╗██╔════╝
██████╔╝█████╗  ██████╔╝█████╗
██╔═══╝ ██╔══╝  ██╔═══╝ ██╔══╝
██║     ███████╗██║     ███████╗
╚═╝     ╚══════╝╚═╝     ╚══════╝
        `))

        console.log(chalk.cyanBright('\n🐸 CONEXIÓN PEPE BOT\n'))

        const logger = pino({ level: 'silent' })

        const { state, saveCreds } =
            await useMultiFileAuthState('./session')

        let option = ''
        let number = ''

        // 🔐 LOGIN
        if (!state.creds.registered) {
            console.log(chalk.magenta('\n¿CÓMO QUIERES VINCULAR WHATSAPP?\n'))
            console.log('1. Código de vinculación')
            console.log('2. Código QR\n')

            option = (await question('Selecciona (1 o 2): ')).trim()

            if (option !== '1' && option !== '2') {
                throw new Error('Opción inválida.')
            }

            if (option === '1') {
                number = (
                    await question(
                        '\n📱 Número con código de país, sin + ni espacios: '
                    )
                ).replace(/\D/g, '')

                if (!/^\d{8,15}$/.test(number)) {
                    throw new Error('Número de teléfono inválido.')
                }
            }
        }

        // 🌐 VERSIÓN
        console.log(chalk.yellow('\n🌐 Consultando versión de WhatsApp Web...'))

        const { version } = await fetchLatestBaileysVersion()

        console.log(
            chalk.cyan('🌐 Versión de Baileys:'),
            version.join('.')
        )

        // 🔌 SOCKET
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
            printQRInTerminal: false,
            connectTimeoutMs: 60000,
            keepAliveIntervalMs: 30000
        })

        // Estado para el index
        sock.__pairingInProgress = !state.creds.registered

        let pairingRequested = false
        let connectionClosed = false

        // 💾 GUARDAR CREDENCIALES
        sock.ev.on('creds.update', saveCreds)

        // 📡 EVENTOS DE CONEXIÓN
        sock.ev.on('connection.update', async (update) => {
            const { connection, qr, lastDisconnect } = update

            if (connection === 'connecting') {
                console.log(chalk.yellow('\n🔄 Conectando con WhatsApp...'))

                // 🔑 SOLICITAR CÓDIGO UNA SOLA VEZ
                if (
                    !state.creds.registered &&
                    option === '1' &&
                    !pairingRequested &&
                    !connectionClosed
                ) {
                    pairingRequested = true

                    try {
                        await sleep(1000)

                        if (connectionClosed) return

                        console.log(chalk.yellow(
                            '\n⏳ Solicitando código de vinculación...'
                        ))

                        const code = await sock.requestPairingCode(number)

                        console.log(chalk.greenBright(
                            `\n🔑 Código de vinculación: ${code}\n`
                        ))

                        console.log(chalk.cyan(
                            'WhatsApp → Dispositivos vinculados → Vincular dispositivo → Vincular con número de teléfono.'
                        ))

                    } catch (error) {
                        console.log(
                            chalk.red('\n❌ No se pudo generar el código:'),
                            error?.message || error
                        )
                    }
                }
            }

            // 📲 CÓDIGO QR
            if (qr && !state.creds.registered && option === '2') {
                console.log(chalk.greenBright(
                    '\n📲 ESCANEA ESTE CÓDIGO QR:\n'
                ))

                qrcode.generate(qr, { small: true })
            }

            // ✅ CONECTADO
            if (connection === 'open') {
                sock.__pairingInProgress = false

                console.log(chalk.greenBright(
                    '\n✅ PEPE BOT CONECTADO\n'
                ))

                if (!rl.closed) rl.close()
            }

            // ❌ CERRADO
            if (connection === 'close') {
                connectionClosed = true

                const reason =
                    lastDisconnect?.error?.output?.statusCode

                console.log(chalk.red(
                    `\n❌ Conexión cerrada. Código: ${reason ?? 'desconocido'}`
                ))

                if (
                    reason === DisconnectReason.loggedOut ||
                    reason === 401
                ) {
                    console.log(chalk.red(
                        '🔐 La sesión fue rechazada. Necesita una nueva vinculación.'
                    ))
                } else if (reason === 405) {
                    console.log(chalk.yellow(
                        '⚠️ WhatsApp rechazó el establecimiento de la conexión.'
                    ))
                } else if (reason === 515) {
                    console.log(chalk.yellow(
                        '🔄 WhatsApp solicita reiniciar el socket.'
                    ))
                }
            }
        })

        if (state.creds.registered) {
            console.log(chalk.green(
                '\n🔐 Sesión detectada, conectando automáticamente...\n'
            ))

            if (!rl.closed) rl.close()
        }

        return sock

    } catch (error) {
        if (!rl.closed) rl.close()

        console.error(
            chalk.red('\n❌ Error en conexión PEPE BOT:'),
            error?.message || error
        )

        throw error
    }
}
