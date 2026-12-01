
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
// 🐸 PEPE BOT - SISTEMA DE CONEXIÓN
// ======================================

const SESSION_DIR = './session'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

let rl = null
let pairingRequested = false
let pairingOption = null

function createReadline() {
    if (!rl || rl.closed) {
        rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout
        })
    }
    return rl
}

const question = text => new Promise(resolve => {
    createReadline().question(text, answer => resolve(answer.trim()))
})

function closeReadline() {
    if (rl && !rl.closed) {
        rl.close()
    }
    rl = null
}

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
        `)
    )

    console.log(chalk.cyanBright.bold('\n🐸 PEPE BOT - CONEXIÓN\n'))

    if (!fs.existsSync(SESSION_DIR)) {
        fs.mkdirSync(SESSION_DIR, { recursive: true })
    }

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
        defaultQueryTimeoutMs: 60000,
        keepAliveIntervalMs: 30000,
        markOnlineOnConnect: false,
        syncFullHistory: false,
        generateHighQualityLinkPreview: false
    })

    sock.__pairingInProgress = !sessionRegistered

    // ======================================
    // 🔐 MENÚ DE VINCULACIÓN
    // ======================================

    if (!sessionRegistered) {
        console.log(chalk.magentaBright('\n¿CÓMO QUIERES CONECTAR PEPE BOT?\n'))
        console.log(chalk.white('1. Código de vinculación'))
        console.log(chalk.white('2. Código QR\n'))

        const option = await question(
            chalk.cyanBright('Selecciona (1 o 2): ')
        )

        if (option !== '1' && option !== '2') {
            console.log(chalk.red('\n❌ Opción no válida.'))
            closeReadline()
            sock.end(undefined)
            throw new Error('Opción de conexión no válida')
        }

        pairingOption = option

        // ======================================
        // 📱 CÓDIGO DE VINCULACIÓN
        // ======================================

        if (option === '1') {
            let number = await question(
                chalk.cyan('\n📱 Ingresa tu número con código de país: ')
            )

            number = number.replace(/\D/g, '')

            if (!number || number.length < 10) {
                console.log(chalk.red('\n❌ Número no válido.'))
                closeReadline()
                sock.end(undefined)
                throw new Error('Número de teléfono no válido')
            }

            console.log(chalk.yellow('\n⏳ Esperando conexión para solicitar el código...\n'))

            sock.ev.on('connection.update', async ({ connection }) => {
                if (
                    connection !== 'connecting' ||
                    pairingRequested ||
                    pairingOption !== '1'
                ) return

                pairingRequested = true

                try {
                    await sleep(1500)

                    if (sock.ws?.readyState !== 1) {
                        console.log(chalk.yellow(
                            '\n⚠️ El socket todavía no está listo para vincular.'
                        ))
                        return
                    }

                    const code = await sock.requestPairingCode(number)

                    console.log(
                        chalk.greenBright.bold('\n🔑 CÓDIGO DE VINCULACIÓN:\n')
                    )
                    console.log(
                        chalk.white.bold(`       ${code}\n`)
                    )
                    console.log(
                        chalk.cyan('Ingresa este código en WhatsApp > Dispositivos vinculados.\n')
                    )

                } catch (error) {
                    console.log(
                        chalk.red('\n❌ Error generando el código:'),
                        error?.message || error
                    )
                }
            })
        }

        // ======================================
        // 📲 CÓDIGO QR
        // ======================================

        if (option === '2') {
            console.log(chalk.yellow('\n⏳ Esperando código QR...\n'))

            sock.ev.on('connection.update', ({ qr }) => {
                if (!qr || pairingOption !== '2') return

                console.log(chalk.greenBright('\n📲 ESCANEA EL QR:\n'))

                qrcode.generate(qr, { small: true })
            })
        }
    } else {
        console.log(
            chalk.greenBright('\n🔐 Sesión encontrada. Conectando automáticamente...\n')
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

            closeReadline()
        }

        if (connection === 'close') {
            const reason =
                lastDisconnect?.error?.output?.statusCode

            console.log(
                chalk.redBright(`\n❌ CONEXIÓN CERRADA (${reason ?? 'DESCONOCIDO'})\n`)
            )

            if (reason === DisconnectReason.loggedOut) {
                console.log(
                    chalk.red('La sesión fue cerrada. Será necesario vincular nuevamente.')
                )
            }

            closeReadline()
        }
    })

    // ======================================
    // 💾 GUARDAR CREDENCIALES
    // ======================================

    sock.ev.on('creds.update', saveCreds)

    return sock
}
