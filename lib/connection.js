
import makeWASocket, {
    useMultiFileAuthState,
    DisconnectReason,
    fetchLatestBaileysVersion,
    makeCacheableSignalKeyStore
} from '@whiskeysockets/baileys'

import pino from 'pino'
import chalk from 'chalk'
import readline from 'readline'
import fs from 'node:fs'
import qrcode from 'qrcode-terminal'

// ======================================
// 🐸 PEPE BOT
// ======================================

const SESSION_DIR = './session'

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
})

const question = text =>
    new Promise(resolve => rl.question(text, resolve))

export async function connect() {
    console.clear()

    console.log(chalk.greenBright.bold(`
██████╗ ███████╗██████╗ ███████╗
██╔══██╗██╔════╝██╔══██╗██╔════╝
██████╔╝█████╗  ██████╔╝█████╗
██╔═══╝ ██╔══╝  ██╔═══╝ ██╔══╝
██║     ███████╗██║     ███████╗
╚═╝     ╚══════╝╚═╝     ╚══════╝
    `))

    console.log(chalk.cyanBright.bold('\n🐸 PEPE BOT - CONEXIÓN\n'))

    fs.mkdirSync(SESSION_DIR, { recursive: true })

    const { state, saveCreds } =
        await useMultiFileAuthState(SESSION_DIR)

    const sessionRegistered = Boolean(state.creds.registered)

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
        printQRInTerminal: false,
        connectTimeoutMs: 60000,
        keepAliveIntervalMs: 30000,
        markOnlineOnConnect: false,
        syncFullHistory: false
    })

    sock.__pairingInProgress = !sessionRegistered

    // ======================================
    // 🔐 MENÚ DE CONEXIÓN
    // ======================================

    if (!sessionRegistered) {
        console.log(chalk.magentaBright('\n¿CÓMO QUIERES CONECTAR PEPE BOT?\n'))
        console.log('1. Código de vinculación')
        console.log('2. Código QR\n')

        const option = (await question('Selecciona (1 o 2): ')).trim()

        // ======================================
        // 🔑 CÓDIGO DE VINCULACIÓN
        // ======================================

        if (option === '1') {
            let number = await question(
                '\n📱 Ingresa tu número con código de país: '
            )

            number = number.replace(/\D/g, '')

            if (number.length < 10) {
                console.log(chalk.red('\n❌ Número no válido.'))
                sock.end(undefined)
                throw new Error('Número no válido')
            }

            console.log(
                chalk.yellow('\n⏳ Esperando conexión para solicitar código...\n')
            )

            // ÚNICO INTENTO DE SOLICITUD
            setTimeout(async () => {
                try {
                    console.log(
                        chalk.cyan('\n🔄 Solicitando código de vinculación...\n')
                    )

                    const code = await sock.requestPairingCode(number)

                    console.log(
                        chalk.greenBright.bold('\n🔑 CÓDIGO DE VINCULACIÓN:\n')
                    )

                    console.log(
                        chalk.white.bold(`       ${code}\n`)
                    )

                    console.log(
                        chalk.cyan(
                            'Ingresa el código en WhatsApp > Dispositivos vinculados.\n'
                        )
                    )

                } catch (error) {
                    console.log(
                        chalk.red('\n❌ Error generando código:'),
                        error?.message || error
                    )
                }
            }, 3000)

        } else if (option === '2') {

            // ======================================
            // 📲 CÓDIGO QR
            // ======================================

            sock.ev.on('connection.update', ({ qr }) => {
                if (!qr) return

                console.log(chalk.greenBright('\n📲 ESCANEA ESTE QR:\n'))
                qrcode.generate(qr, { small: true })
            })

        } else {
            console.log(chalk.red('\n❌ Opción no válida.'))
            sock.end(undefined)
            throw new Error('Opción no válida')
        }

    } else {
        console.log(
            chalk.greenBright('\n🔐 Sesión detectada, conectando automáticamente...\n')
        )
    }

    // ======================================
    // 📡 ESTADO DE CONEXIÓN
    // ======================================

    sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {

        if (connection === 'open') {
            sock.__pairingInProgress = false

            console.log(
                chalk.greenBright.bold('\n✅ PEPE BOT CONECTADO CON ÉXITO\n')
            )

            rl.close()
        }

        if (connection === 'close') {
            const reason =
                lastDisconnect?.error?.output?.statusCode

            console.log(
                chalk.redBright(
                    `\n❌ CONEXIÓN CERRADA (${reason ?? 'DESCONOCIDO'})\n`
                )
            )

            if (reason === DisconnectReason.loggedOut) {
                console.log(
                    chalk.red('La sesión fue cerrada. Necesitas vincular nuevamente.')
                )
            }
        }
    })

    // ======================================
    // 💾 GUARDAR SESIÓN
    // ======================================

    sock.ev.on('creds.update', saveCreds)

    return sock
}
