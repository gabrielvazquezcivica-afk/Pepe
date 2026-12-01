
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

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
})

const question = text =>
    new Promise(resolve => rl.question(text, resolve))

const sleep = ms =>
    new Promise(resolve => setTimeout(resolve, ms))

export async function connect() {
    console.clear()

    console.log(chalk.greenBright.bold(`
██████╗ ███████╗██████╗ ███████╗
██╔══██╗██╔════╝██╔══██╗██╔════╝
██████╔╝█████╗  ██████╔╝█████╗
██╔═══╝ ██╔══╝  ██╔═══╝ ██╔══╝
██║     ███████╗██║     ███████╗
╚══════╝ ╚══════╝╚══════╝ ╚══════╝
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
        defaultQueryTimeoutMs: 60000,
        keepAliveIntervalMs: 30000,
        markOnlineOnConnect: false,
        syncFullHistory: false
    })

    sock.__pairingInProgress = !sessionRegistered

    // ======================================
    // 📡 VARIABLES DE CONTROL
    // ======================================

    let option = null
    let socketClosed = false
    let socketOpened = false
    let pairingRequested = false
    let pendingQR = null

    // ======================================
    // 📡 DETECTOR DE CONEXIÓN
    // REGISTRADO INMEDIATAMENTE
    // ======================================

    sock.ev.on('connection.update', update => {
        const { connection, lastDisconnect, qr } = update

        if (connection === 'connecting') {
            console.log(
                chalk.yellow('\n🔄 Conectando con WhatsApp...')
            )
        }

        if (qr) {
            pendingQR = qr

            if (option === '2') {
                console.log(
                    chalk.greenBright('\n📲 ESCANEA ESTE QR:\n')
                )
                qrcode.generate(qr, { small: true })
                pendingQR = null
            }
        }

        if (connection === 'open') {
            socketOpened = true
            socketClosed = false
            sock.__pairingInProgress = false

            console.log(
                chalk.greenBright.bold('\n✅ PEPE BOT CONECTADO\n')
            )

            if (!rl.closed) rl.close()
        }

        if (connection === 'close') {
            socketClosed = true

            const error = lastDisconnect?.error
            const status = error?.output?.statusCode

            console.log(chalk.redBright('\n❌ SOCKET CERRADO'))
            console.log(chalk.yellow('Código:'), status ?? 'Sin código')
            console.log(chalk.yellow('Mensaje:'), error?.message ?? 'Sin mensaje')

            if (error?.output) {
                console.log(
                    chalk.gray(
                        'Detalles:',
                        JSON.stringify(error.output)
                    )
                )
            }

            if (status === DisconnectReason.loggedOut) {
                console.log(
                    chalk.red('\nLa sesión fue cerrada. Debes vincular nuevamente.')
                )
            }

            console.log(chalk.gray('\nStack:'))
            console.log(chalk.gray(error?.stack ?? 'Sin información adicional'))
        }
    })

    // ======================================
    // 💾 GUARDAR CREDENCIALES
    // ======================================

    sock.ev.on('creds.update', saveCreds)

    // ======================================
    // 🔐 MENÚ DE CONEXIÓN
    // ======================================

    if (!sessionRegistered) {
        console.log(chalk.magentaBright('\n¿CÓMO QUIERES CONECTAR PEPE BOT?\n'))
        console.log('1. Código de vinculación')
        console.log('2. Código QR\n')

        option = (await question('Selecciona (1 o 2): ')).trim()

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

            // ======================================
            // 🔑 SOLICITAR CÓDIGO
            // ======================================

            await sleep(3000)

            if (socketClosed) {
                console.log(
                    chalk.red('\n❌ No se solicitó el código porque el socket ya estaba cerrado.')
                )
                console.log(
                    chalk.yellow('Revisa arriba el código y mensaje del cierre.')
                )
            } else if (socketOpened) {
                console.log(
                    chalk.green('\nLa sesión ya está conectada.')
                )
            } else if (!pairingRequested) {
                pairingRequested = true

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
                        chalk.red('\n❌ ERROR GENERANDO CÓDIGO')
                    )

                    console.log(
                        chalk.yellow('Mensaje:'),
                        error?.message ?? error
                    )

                    console.log(
                        chalk.gray(error?.stack ?? 'Sin stack adicional')
                    )
                }
            }
        }

        else if (option === '2') {
            console.log(
                chalk.yellow('\n⏳ Esperando código QR...\n')
            )

            if (pendingQR) {
                console.log(
                    chalk.greenBright('\n📲 ESCANEA ESTE QR:\n')
                )

                qrcode.generate(pendingQR, { small: true })
                pendingQR = null
            }
        }

        else {
            console.log(chalk.red('\n❌ Opción no válida.'))
            sock.end(undefined)
            throw new Error('Opción no válida')
        }
    } else {
        console.log(
            chalk.greenBright('\n🔐 Sesión detectada. Conectando automáticamente...\n')
        )
    }

    return sock
}
