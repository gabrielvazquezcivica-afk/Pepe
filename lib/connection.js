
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

const question = (rl, text) =>
    new Promise(resolve => rl.question(text, resolve))

const sleep = ms =>
    new Promise(resolve => setTimeout(resolve, ms))

export async function connect({ forcePairingMenu = false } = {}) {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    })

    const logger = pino({ level: 'silent' })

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
        console.log(chalk.gray('📂 Sesión: ' + AUTH_DIR))

        let option = ''

        // Mostrar menú si no hay sesión o se solicita una nueva vinculación.
        let { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR)

        if (!state.creds.registered || forcePairingMenu) {
            console.log(chalk.magenta('\n¿CÓMO QUIERES VINCULAR WHATSAPP?\n'))
            console.log(chalk.white('1. Código de vinculación'))
            console.log(chalk.white('2. Código QR\n'))

            option = (await question(
                rl,
                'Selecciona (1 o 2): '
            )).trim()

            if (option !== '1' && option !== '2') {
                throw new Error('Opción inválida')
            }

            // Solo borrar la sesión cuando el usuario elige volver a vincular.
            if (forcePairingMenu) {
                console.log(chalk.yellow('\n🧹 Preparando una sesión nueva...'))

                await fs.rm(AUTH_DIR, {
                    recursive: true,
                    force: true
                })

                ;({ state, saveCreds } =
                    await useMultiFileAuthState(AUTH_DIR))
            }
        }

        let number = ''

        if (!state.creds.registered && option === '1') {
            number = (await question(
                rl,
                '\n📱 Número con código de país, sin + ni espacios: '
            )).replace(/\D/g, '')

            if (!/^\d{8,15}$/.test(number)) {
                throw new Error('El número ingresado no es válido')
            }
        }

        const { version } = await fetchLatestBaileysVersion()

        console.log(
            chalk.gray(`\n📡 Usando WhatsApp Web ${version.join('.')}`)
        )

        const sock = makeWASocket({
            version,
            logger,
            auth: {
                creds: state.creds,
                keys: makeCacheableSignalKeyStore(state.keys, logger)
            },
            printQRInTerminal: false,
            browser: ['PEPE BOT', 'Chrome', '1.0.0']
        })

        sock.ev.on('creds.update', saveCreds)

        sock.ev.on('connection.update', ({ connection, qr }) => {
            if (connection === 'open') {
                console.log(chalk.greenBright('\n✅ PEPE BOT CONECTADO\n'))

                if (!rl.closed) rl.close()
            }

            if (qr && !state.creds.registered && option === '2') {
                console.log(chalk.green('\n📲 ESCANEA ESTE CÓDIGO QR:\n'))
                qrcode.generate(qr, { small: true })
            }
        })

        if (!state.creds.registered && option === '1') {
            await sleep(2000)

            const code = await sock.requestPairingCode(number)

            console.log(chalk.greenBright(
                `\n🔑 CÓDIGO DE VINCULACIÓN: ${code}\n`
            ))

            console.log(chalk.cyan(
                'WhatsApp → Dispositivos vinculados → Vincular dispositivo → Vincular con número de teléfono.'
            ))

            if (!rl.closed) rl.close()
        } else if (state.creds.registered) {
            console.log(chalk.green(
                '\n🔐 Sesión guardada. Intentando conectar...\n'
            ))

            if (!rl.closed) rl.close()
        }

        return sock

    } catch (error) {
        if (!rl.closed) rl.close()
        throw error
    }
}
