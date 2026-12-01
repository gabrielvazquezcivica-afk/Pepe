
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

        const sessionExists = fs.existsSync('./session')

        // Si se solicita una nueva vinculación, eliminar la sesión anterior.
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

        // Guardar credenciales.
        sock.ev.on('creds.update', saveCreds)

        // LOGIN
        if (!sessionExists || forcePairingMenu || !state.creds.registered) {

            console.log(chalk.magentaBright(
                '\n¿CÓMO QUIERES INICIAR SESIÓN?\n'
            ))

            console.log(chalk.white('1. Código de vinculación'))
            console.log(chalk.white('2. Código QR\n'))

            const option = (
                await question(rl, 'Selecciona (1 o 2): ')
            ).trim()

            if (option !== '1' && option !== '2') {
                throw new Error('Opción inválida.')
            }

            // CÓDIGO DE VINCULACIÓN
            if (option === '1') {

                const number = (
                    await question(
                        rl,
                        '\n📱 Ingresa tu número con código de país: '
                    )
                ).replace(/\D/g, '')

                if (!/^\d{8,15}$/.test(number)) {
                    throw new Error('Número de teléfono inválido.')
                }

                setTimeout(async () => {
                    try {
                        console.log(chalk.yellow(
                            '\n⏳ Solicitando código de vinculación...'
                        ))

                        const code = await sock.requestPairingCode(number)

                        console.log(
                            chalk.greenBright(
                                `\n🔑 CÓDIGO DE VINCULACIÓN: ${code}\n`
                            )
                        )

                        console.log(chalk.cyan(
                            'WhatsApp → Dispositivos vinculados → Vincular dispositivo → Vincular con número de teléfono.'
                        ))

                    } catch (error) {
                        console.log(
                            chalk.red('\n❌ Error generando código:'),
                            error?.output?.statusCode || error?.message || error
                        )
                    }
                }, 3000)

            }

            // CÓDIGO QR
            if (option === '2') {

                sock.ev.on('connection.update', ({ qr }) => {

                    if (qr) {
                        console.log(chalk.greenBright(
                            '\n📲 ESCANEA ESTE CÓDIGO QR:\n'
                        ))

                        qrcode.generate(qr, { small: true })
                    }

                })
            }

        } else {

            console.log(chalk.greenBright(
                '\n🔐 Sesión detectada, conectando automáticamente...\n'
            ))
        }

        // CONEXIÓN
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

        if (sessionExists && state.creds.registered && !forcePairingMenu) {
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
