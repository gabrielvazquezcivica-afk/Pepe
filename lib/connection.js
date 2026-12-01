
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

const question = (rl, text) =>
    new Promise(resolve => rl.question(text, resolve))

const sleep = ms =>
    new Promise(resolve => setTimeout(resolve, ms))

export async function connect({ forcePairingMenu = false } = {}) {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    })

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

        // Solo eliminar sesión cuando se solicita una nueva vinculación.
        if (forcePairingMenu) {
            console.log(chalk.yellow('\n🧹 Preparando nueva sesión...'))

            fs.rmSync('./session', {
                recursive: true,
                force: true
            })
        }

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

        sock.ev.on('creds.update', saveCreds)

        let option = ''
        let latestQr = ''
        let qrShown = false

        // Esperar a que Baileys inicie realmente el socket.
        let resolveReady
        let rejectReady
        let ready = false

        const socketReady = new Promise((resolve, reject) => {
            resolveReady = resolve
            rejectReady = reject
        })

        sock.ev.on('connection.update', ({ connection, qr, lastDisconnect }) => {

            if (qr) {
                latestQr = qr

                if (option === '2' && !qrShown) {
                    qrShown = true

                    console.log(chalk.greenBright(
                        '\n📲 ESCANEA ESTE CÓDIGO QR:\n'
                    ))

                    qrcode.generate(qr, { small: true })
                }
            }

            if (!ready && (connection === 'connecting' || qr)) {
                ready = true
                resolveReady()
            }

            if (!ready && connection === 'close') {
                const reason =
                    lastDisconnect?.error?.output?.statusCode

                rejectReady(
                    new Error(`Socket cerrado antes de iniciar. Código: ${reason ?? 'desconocido'}`)
                )
            }

            if (connection === 'open') {
                console.log(chalk.greenBright(
                    '\n✅ PEPE BOT CONECTADO\n'
                ))

                if (!rl.closed) rl.close()
            }

            if (connection === 'close') {
                const reason =
                    lastDisconnect?.error?.output?.statusCode

                console.log(chalk.red(
                    `\n❌ Conexión cerrada. Código: ${reason ?? 'desconocido'}`
                ))

                if (
                    reason === DisconnectReason.loggedOut ||
                    reason === 401
                ) {
                    console.log(chalk.yellow(
                        '⚠️ La sesión necesita volver a vincularse.'
                    ))
                }
            }
        })

        const necesitaVinculacion =
            forcePairingMenu || !state.creds.registered

        if (necesitaVinculacion) {
            console.log(chalk.magentaBright(
                '\n¿CÓMO QUIERES INICIAR SESIÓN?\n'
            ))

            console.log(chalk.white('1. Código de vinculación'))
            console.log(chalk.white('2. Código QR\n'))

            option = (
                await question(rl, 'Selecciona (1 o 2): ')
            ).trim()

            if (option !== '1' && option !== '2') {
                throw new Error('Opción inválida.')
            }

            if (option === '1') {
                const number = (
                    await question(
                        rl,
                        '\n📱 Ingresa tu número con código de país, sin + ni espacios: '
                    )
                ).replace(/\D/g, '')

                if (!/^\d{8,15}$/.test(number)) {
                    throw new Error('Número de teléfono inválido.')
                }

                console.log(chalk.yellow(
                    '\n⏳ Esperando que WhatsApp inicie la conexión...'
                ))

                // No solicitar el código antes de que el socket esté listo.
                await Promise.race([
                    socketReady,
                    sleep(20000).then(() => {
                        throw new Error(
                            'Tiempo agotado esperando el inicio del socket.'
                        )
                    })
                ])

                await sleep(1000)

                console.log(chalk.yellow(
                    '\n⏳ Solicitando código de vinculación...'
                ))

                const code = await sock.requestPairingCode(number)

                console.log(chalk.greenBright(
                    `\n🔑 CÓDIGO DE VINCULACIÓN: ${code}\n`
                ))

                console.log(chalk.cyan(
                    'WhatsApp → Dispositivos vinculados → Vincular dispositivo → Vincular con número de teléfono.'
                ))
            }

            if (option === '2' && latestQr && !qrShown) {
                qrShown = true

                console.log(chalk.greenBright(
                    '\n📲 ESCANEA ESTE CÓDIGO QR:\n'
                ))

                qrcode.generate(latestQr, { small: true })
            }

        } else {
            console.log(chalk.greenBright(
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
