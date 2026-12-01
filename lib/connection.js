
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
// 🐸 PEPE BOT - CONEXIÓN
// ======================================

const SESSION_DIR = './session'

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

let rl = null

function createReadline() {
    if (!rl || rl.closed) {
        rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout
        })
    }

    return rl
}

function question(text) {
    return new Promise(resolve => {
        createReadline().question(text, answer => resolve(answer.trim()))
    })
}

function closeReadline() {
    if (rl && !rl.closed) rl.close()
    rl = null
}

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

    let option = null
    let number = null
    let pairingRequested = false
    let qrListenerInstalled = false
    let connectionOpened = false

    // ======================================
    // MENÚ
    // ======================================

    if (!sessionRegistered) {
        console.log(chalk.magentaBright('¿CÓMO QUIERES CONECTAR PEPE BOT?\n'))
        console.log('1. Código de vinculación')
        console.log('2. Código QR\n')

        option = await question('Selecciona (1 o 2): ')

        if (option !== '1' && option !== '2') {
            closeReadline()
            throw new Error('Opción no válida')
        }

        if (option === '1') {
            number = await question(
                '\n📱 Ingresa tu número con código de país: '
            )

            number = number.replace(/\D/g, '')

            if (number.length < 10) {
                closeReadline()
                throw new Error('Número de teléfono no válido')
            }
        }
    }

    // ======================================
    // VERSIÓN Y SOCKET
    // ======================================

    const { version } = await fetchLatestBaileysVersion()

    console.log(
        chalk.gray(`\nWhatsApp Web: ${version.join('.')}`)
    )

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
    // GUARDAR CREDENCIALES
    // ======================================

    sock.ev.on('creds.update', saveCreds)

    // ======================================
    // QR
    // ======================================

    if (!sessionRegistered && option === '2') {
        sock.ev.on('connection.update', ({ qr }) => {
            if (!qr) return

            console.log(chalk.greenBright('\n📲 ESCANEA ESTE QR:\n'))
            qrcode.generate(qr, { small: true })
        })

        qrListenerInstalled = true
    }

    // ======================================
    // CÓDIGO DE VINCULACIÓN
    // ======================================

    if (!sessionRegistered && option === '1') {
        console.log(
            chalk.yellow('\n⏳ Esperando que WhatsApp prepare la conexión...\n')
        )

        const solicitarCodigo = async () => {
            if (pairingRequested || connectionOpened) return

            pairingRequested = true

            try {
                await sleep(2000)

                if (connectionOpened) return

                console.log(chalk.yellow('🔄 Solicitando código de vinculación...'))

                const code = await sock.requestPairingCode(number)

                console.log(chalk.greenBright.bold('\n🔑 CÓDIGO DE VINCULACIÓN:\n'))
                console.log(chalk.white.bold(`       ${code}\n`))
                console.log(
                    chalk.cyan('Ingresa el código en WhatsApp > Dispositivos vinculados.\n')
                )
            } catch (error) {
                pairingRequested = false

                console.log(
                    chalk.red('\n❌ No se pudo generar el código:'),
                    error?.message || error
                )
            }
        }

        // Solicitar después de iniciar el socket.
        // Si aparece connecting, también se intenta desde ese evento.
        sock.ev.on('connection.update', ({ connection }) => {
            if (connection === 'connecting') {
                solicitarCodigo()
            }
        })

        // Respaldo para el caso en que connecting ya haya ocurrido.
        setTimeout(() => {
            solicitarCodigo()
        }, 3000)
    }

    // ======================================
    // ESTADO DE CONEXIÓN
    // ======================================

    sock.ev.on('connection.update', ({ connection, lastDisconnect }) => {
        if (connection === 'open') {
            connectionOpened = true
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
                chalk.redBright(
                    `\n❌ CONEXIÓN CERRADA (${reason ?? 'DESCONOCIDO'})\n`
                )
            )

            if (reason === DisconnectReason.loggedOut) {
                console.log(chalk.red(
                    'La sesión fue cerrada. Será necesario vincular nuevamente.'
                ))
            }

            closeReadline()
        }
    })

    return sock
}
