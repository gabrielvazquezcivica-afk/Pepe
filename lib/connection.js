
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

const SESSION_DIR = './session'

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
})

const question = (text) =>
    new Promise(resolve => rl.question(text, resolve))

let connectionStarted = false

export async function connect() {
    console.log(chalk.greenBright.bold(`
██████╗ ███████╗██████╗ ███████╗
██╔══██╗██╔════╝██╔══██╗██╔════╝
██████╔╝█████╗  ██████╔╝█████╗
██╔═══╝ ██╔══╝  ██╔═══╝ ██╔══╝
██║     ███████╗██║     ███████╗
╚══════╝ ╚══════╝╚══════╝╚══════╝
    `))

    console.log(chalk.greenBright('\n🐸 PEPE BOT - CONEXIÓN\n'))

    if (connectionStarted) {
        throw new Error('Ya existe un proceso de conexión inicial.')
    }

    connectionStarted = true

    try {
        if (!fs.existsSync(SESSION_DIR)) {
            fs.mkdirSync(SESSION_DIR, { recursive: true })
        }

        const { state, saveCreds } =
            await useMultiFileAuthState(SESSION_DIR)

        const { version, isLatest } =
            await fetchLatestBaileysVersion()

        const logger = pino({ level: 'silent' })

        console.log(chalk.gray(
            `WhatsApp Web: ${version.join('.')}`
        ))

        console.log(chalk.gray(
            `Versión más reciente: ${isLatest ? 'Sí' : 'No'}`
        ))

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
            browser: ['PEPE BOT', 'Chrome', '1.0.0']
        })

        sock.ev.on('creds.update', saveCreds)

        const sessionExists = state.creds.registered

        if (!sessionExists) {
            console.log(chalk.cyan('\nSelecciona el método de conexión:\n'))
            console.log('1. Código de vinculación')
            console.log('2. Código QR\n')

            const option = (await question('Opción: ')).trim()

            if (option === '1') {
                let number = await question(
                    '\nNúmero con código de país (ej. 521234567890): '
                )

                number = number.replace(/\D/g, '')

                if (!number || number.length < 10) {
                    throw new Error('Número de teléfono inválido.')
                }

                try {
                    console.log(chalk.yellow(
                        '\nSolicitando código de vinculación...\n'
                    ))

                    await new Promise(resolve =>
                        setTimeout(resolve, 5000)
                    )

                    if (!sock.ws || sock.ws.readyState !== 1) {
                        throw new Error(
                            'El WebSocket no está conectado. No se solicitará el código.'
                        )
                    }

                    const code = await sock.requestPairingCode(number)

                    console.log(chalk.greenBright(
                        `\n🔑 Código de vinculación: ${code}\n`
                    ))

                    console.log(chalk.cyan(
                        'Introduce el código en WhatsApp > Dispositivos vinculados.'
                    ))
                } catch (error) {
                    console.error(
                        chalk.red('\n❌ ERROR GENERANDO CÓDIGO')
                    )

                    console.error('Mensaje:', error?.message)
                    console.error(
                        'HTTP:',
                        error?.output?.statusCode
                    )
                    console.error('Detalles:', error?.output)
                }
            } else if (option === '2') {
                console.log(chalk.green(
                    '\nEsperando código QR...\n'
                ))

                sock.ev.on('connection.update', ({ qr }) => {
                    if (qr) {
                        qrcode.generate(qr, { small: true })
                    }
                })
            } else {
                throw new Error('Opción de conexión inválida.')
            }
        } else {
            console.log(chalk.green(
                '\nSesión existente. Conectando automáticamente...\n'
            ))
        }

        sock.ev.on('connection.update', ({
            connection,
            lastDisconnect
        }) => {
            if (connection === 'connecting') {
                console.log(chalk.yellow(
                    '🔄 Conectando con WhatsApp...'
                ))
            }

            if (connection === 'open') {
                console.log(chalk.greenBright(
                    '\n✅ PEPE BOT CONECTADO CORRECTAMENTE\n'
                ))

                if (!rl.closed) rl.close()
            }

            if (connection === 'close') {
                const error = lastDisconnect?.error

                console.log(chalk.red(
                    '\n❌ CONEXIÓN CERRADA'
                ))

                console.log(
                    'Código:',
                    error?.output?.statusCode ?? 'Desconocido'
                )

                console.log(
                    'Mensaje:',
                    error?.message ?? 'Sin mensaje'
                )

                console.log(
                    'Detalles:',
                    error?.output ?? 'Sin detalles'
                )
            }
        })

        return sock
    } catch (error) {
        connectionStarted = false
        throw error
    }
}
