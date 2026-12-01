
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
import fs from 'node:fs/promises'
import path from 'node:path'

const AUTH_DIR = path.resolve(process.cwd(), 'session')

const sleep = ms =>
    new Promise(resolve => setTimeout(resolve, ms))

const question = (rl, text) =>
    new Promise(resolve => rl.question(text, resolve))

async function esperarInicio(sock) {
    return new Promise((resolve, reject) => {
        let terminado = false

        const finalizar = (error = null) => {
            if (terminado) return

            terminado = true
            clearTimeout(timeout)
            sock.ev.off('connection.update', listener)

            if (error) reject(error)
            else resolve()
        }

        const timeout = setTimeout(() => {
            finalizar(
                new Error('Tiempo agotado esperando el inicio de WhatsApp.')
            )
        }, 20000)

        const listener = ({ connection, qr }) => {
            if (connection === 'connecting' || qr) {
                finalizar()
            }

            if (connection === 'close') {
                finalizar(
                    new Error('WhatsApp cerró la conexión antes de vincular.')
                )
            }
        }

        sock.ev.on('connection.update', listener)
    })
}

async function solicitarCodigo(sock, number) {
    let ultimoError

    for (let intento = 1; intento <= 2; intento++) {
        try {
            console.log(
                chalk.cyan(
                    `\n📡 Preparando código de vinculación (${intento}/2)...`
                )
            )

            // Esperar a que la conexión esté preparada.
            await sleep(5000)

            const code = await sock.requestPairingCode(number)

            if (!code) {
                throw new Error('WhatsApp no devolvió ningún código.')
            }

            return code

        } catch (error) {
            ultimoError = error

            const status =
                error?.output?.statusCode ||
                error?.data?.statusCode

            console.error(
                chalk.yellow(
                    `⚠️ Intento ${intento} fallido: ${error.message}`
                )
            )

            if (status !== 428 || intento === 2) {
                break
            }

            console.log(
                chalk.yellow(
                    '⏳ WhatsApp todavía no está preparado. Esperando antes de reintentar...'
                )
            )

            await sleep(7000)
        }
    }

    throw ultimoError
}

export async function connect({ forcePairingMenu = false } = {}) {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    })

    const logger = pino({ level: 'silent' })

    let sock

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

        console.log(
            chalk.gray('📂 Directorio de sesión: ' + AUTH_DIR)
        )

        await fs.mkdir(AUTH_DIR, { recursive: true })

        let { state, saveCreds } =
            await useMultiFileAuthState(AUTH_DIR)

        let option = ''

        if (!state.creds.registered || forcePairingMenu) {
            console.log(chalk.magentaBright(
                '\n¿CÓMO QUIERES VINCULAR WHATSAPP?\n'
            ))

            console.log(chalk.white('1. Código de vinculación'))
            console.log(chalk.white('2. Código QR\n'))

            option = (
                await question(rl, 'Selecciona (1 o 2): ')
            ).trim()

            if (!['1', '2'].includes(option)) {
                throw new Error('Opción inválida.')
            }

            if (forcePairingMenu) {
                console.log(chalk.yellow(
                    '\n🧹 Preparando una sesión nueva...'
                ))

                await fs.rm(AUTH_DIR, {
                    recursive: true,
                    force: true
                })

                await fs.mkdir(AUTH_DIR, { recursive: true })

                ;({ state, saveCreds } =
                    await useMultiFileAuthState(AUTH_DIR))
            }
        }

        let number = ''

        if (!state.creds.registered && option === '1') {
            number = (
                await question(
                    rl,
                    '\n📱 Número con código de país, sin + ni espacios: '
                )
            ).replace(/\D/g, '')

            if (!/^\d{8,15}$/.test(number)) {
                throw new Error('El número ingresado no es válido.')
            }
        }

        console.log(chalk.cyan(
            '\n🌐 Consultando versión de WhatsApp...'
        ))

        const { version } = await fetchLatestBaileysVersion()

        console.log(chalk.gray(
            `📡 WhatsApp Web ${version.join('.')}`
        ))

        sock = makeWASocket({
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
            browser: ['PEPE BOT', 'Chrome', '1.0.0']
        })

        sock.ev.on('creds.update', saveCreds)

        sock.ev.on('connection.update', ({ connection, qr }) => {
            if (connection === 'open') {
                console.log(chalk.greenBright(
                    '\n✅ PEPE BOT CONECTADO\n'
                ))

                if (!rl.closed) rl.close()
            }

            if (
                qr &&
                !state.creds.registered &&
                option === '2'
            ) {
                console.log(chalk.greenBright(
                    '\n📲 ESCANEA EL SIGUIENTE CÓDIGO QR:\n'
                ))

                qrcode.generate(qr, { small: true })
            }

            if (connection === 'close') {
                const reason =
                    lastDisconnect?.error?.output?.statusCode

                console.log(chalk.red(
                    `\n❌ Conexión cerrada. Código: ${reason ?? 'desconocido'}`
                ))
            }
        })

        if (!state.creds.registered && option === '1') {
            console.log(chalk.yellow(
                '\n⏳ Esperando a que WhatsApp prepare la conexión...'
            ))

            await esperarInicio(sock)

            const code = await solicitarCodigo(sock, number)

            console.log(chalk.greenBright(
                `\n🔑 CÓDIGO DE VINCULACIÓN: ${code}\n`
            ))

            console.log(chalk.cyan(
                'WhatsApp → Dispositivos vinculados → Vincular dispositivo → Vincular con número de teléfono.'
            ))

            console.log(chalk.yellow(
                '\n⌛ Esperando que completes la vinculación...'
            ))

            if (!rl.closed) rl.close()

        } else if (state.creds.registered) {
            console.log(chalk.green(
                '\n🔐 Sesión guardada. Intentando conectar...\n'
            ))

            if (!rl.closed) rl.close()

        } else if (option === '2') {
            console.log(chalk.green(
                '\n📲 Esperando el código QR...'
            ))
        }

        return sock

    } catch (error) {
        if (!rl.closed) rl.close()

        console.error(
            chalk.red('\n❌ ERROR DE CONEXIÓN PEPE BOT:'),
            error?.message || error
        )

        if (sock) {
            try {
                sock.end(new Error('Error durante la vinculación'))
            } catch {}
        }

        throw error
    }
}
