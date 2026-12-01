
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

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

const question = (rl, text) =>
    new Promise(resolve => rl.question(text, resolve))

export async function connect() {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    })

    const logger = pino({ level: 'silent' })

    let sock
    let connectionClosed = false
    let pairingRequested = false

    try {
        console.clear()

        console.log(chalk.green.bold(`
██████╗ ███████╗██████╗ ███████╗
██╔══██╗██╔════╝██╔══██╗██╔════╝
██████╔╝█████╗  ██████╔╝█████╗
██╔═══╝ ██╔══╝  ██╔═══╝ ██╔══╝
██║     ███████╗██║     ███████╗
╚═╝     ╚══════╝╚═╝     ╚══════╝
        PEPE BOT
`))

        const { state, saveCreds } =
            await useMultiFileAuthState('./session')

        let option = ''

        if (!state.creds.registered) {
            console.log(chalk.cyan('\n MÉTODO DE VINCULACIÓN\n'))
            console.log(chalk.white(' 1. Código de vinculación'))
            console.log(chalk.white(' 2. Código QR\n'))

            option = (await question(
                rl,
                chalk.yellow('Selecciona (1 o 2): ')
            )).trim()

            if (!['1', '2'].includes(option)) {
                throw new Error('Opción inválida')
            }
        }

        let number = ''

        if (!state.creds.registered && option === '1') {
            number = (await question(
                rl,
                chalk.yellow('Número con código de país, sin + ni espacios: ')
            )).replace(/\D/g, '')

            if (!/^\d{8,15}$/.test(number)) {
                throw new Error('El número ingresado no es válido')
            }
        }

        console.log(chalk.cyan('\n🌐 Consultando versión de WhatsApp...'))

        const { version } = await fetchLatestBaileysVersion()

        console.log(
            chalk.gray(`Versión de WhatsApp Web: ${version.join('.')}`)
        )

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
            markOnlineOnConnect: false,
            syncFullHistory: false,
            generateHighQualityLinkPreview: false
        })

        sock.ev.on('creds.update', saveCreds)

        sock.ev.on('connection.update', update => {
            const {
                connection,
                qr,
                lastDisconnect
            } = update

            const statusCode =
                lastDisconnect?.error?.output?.statusCode

            if (connection === 'connecting') {
                console.log(chalk.cyan('🔄 Conectando con WhatsApp...'))
            }

            if (qr && !state.creds.registered && option === '2') {
                console.log(chalk.green('\n📲 Escanea este código QR:\n'))
                qrcode.generate(qr, { small: true })
                rl.close()
            }

            if (connection === 'open') {
                connectionClosed = false

                console.log(chalk.green.bold(
                    '\n✅ PEPE BOT CONECTADO CORRECTAMENTE\n'
                ))

                if (rl) rl.close()
            }

            if (connection === 'close') {
                connectionClosed = true

                console.log(chalk.red('\n❌ CONEXIÓN CERRADA'))
                console.log(chalk.yellow(
                    `Código: ${statusCode || 'Desconocido'}`
                ))

                console.log(chalk.gray(
                    `Detalles: ${lastDisconnect?.error?.message || 'Sin detalles'}`
                ))

                if (statusCode === DisconnectReason.loggedOut) {
                    console.log(chalk.red(
                        'La sesión fue cerrada. Será necesario vincular nuevamente.'
                    ))
                }

                if (statusCode === 405) {
                    console.log(chalk.red(
                        'WhatsApp rechazó la conexión. No se solicitará otro código.'
                    ))
                }

                if (rl) rl.close()
            }
        })

        if (!state.creds.registered && option === '1') {
            console.log(chalk.cyan(
                '\n⏳ Preparando código de vinculación...\n'
            ))

            // Esperar a que el socket inicie la conexión.
            await sleep(3000)

            if (connectionClosed) {
                throw new Error(
                    'WhatsApp cerró la conexión antes de solicitar el código.'
                )
            }

            if (pairingRequested) {
                throw new Error('El código ya fue solicitado.')
            }

            pairingRequested = true

            const code = await sock.requestPairingCode(number)

            console.log(chalk.green.bold(
                '\n🔑 CÓDIGO DE VINCULACIÓN:\n'
            ))

            console.log(chalk.white.bold(`       ${code}\n`))

            console.log(chalk.yellow(
                'Abre WhatsApp → Dispositivos vinculados → Vincular dispositivo → Vincular con número de teléfono.'
            ))

            rl.close()
        }

        if (state.creds.registered) {
            console.log(chalk.green(
                '\n🔐 Sesión existente detectada. Intentando conectar...\n'
            ))

            rl.close()
        }

        return sock

    } catch (error) {
        if (rl) rl.close()

        console.log(chalk.red('\n❌ ERROR EN CONNECTION.JS'))
        console.log(chalk.yellow(error.message))

        throw error
    }
}
