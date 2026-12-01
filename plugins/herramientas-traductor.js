
import axios from 'axios'

const API_URL = 'https://api.stellarwa.xyz/tools/translate'
const API_KEY = 'api-xyjFx'

const handler = {}

handler.run = async (sock, m, args = []) => {
    const chat = m.chat || m.key?.remoteJid

    const quoted = m.quoted
    const quotedMsg = quoted?.message || {}

    const textoCitado =
        quoted?.text ||
        quoted?.body ||
        quotedMsg.conversation ||
        quotedMsg.extendedTextMessage?.text ||
        quotedMsg.imageMessage?.caption ||
        quotedMsg.videoMessage?.caption ||
        quotedMsg.documentMessage?.caption ||
        ''

    let idioma = ''
    let texto = ''

    if (quoted && args.length) {
        idioma = args[0]
        texto = textoCitado
    } else {
        idioma = args[0]
        texto = args.slice(1).join(' ').trim()

        if (!texto && quoted) {
            texto = textoCitado
        }
    }

    if (!idioma) {
        return m.reply(
            '🌎 *PEPE TRADUCTOR* 🐸\n\n' +
            'Indica el idioma al que quieres traducir.\n\n' +
            '✨ *Ejemplos:*\n' +
            '• .traductor English Hola\n' +
            '• .traductor Spanish Hello\n' +
            '• Responde a un mensaje con: .traductor English\n\n' +
            '🌐 Puedes usar nombres de idiomas como English, Spanish, French, Japanese, German, Italian, Portuguese, etc.'
        )
    }

    if (!texto) {
        return m.reply('❌ No encontré ningún texto para traducir. Escribe uno o responde a un mensaje.')
    }

    try {
        await sock.sendMessage(chat, {
            react: {
                text: '🌐',
                key: m.key
            }
        })

        await sock.sendPresenceUpdate('composing', chat)

        const { data } = await axios.get(API_URL, {
            params: {
                text: texto,
                to: idioma,
                key: API_KEY
            },
            timeout: 30000
        })

        if (!data?.status || !data?.translated) {
            throw new Error('La API no devolvió una traducción válida.')
        }

        await sock.sendMessage(chat, {
            text:
                `🌎 *PEPE TRADUCTOR* 🐸\n\n` +
                `📥 *Texto original:*\n${texto}\n\n` +
                `📤 *Traducción (${idioma}):*\n${data.translated}\n\n` +
                `💚 _Traducido con StellarWA._`,
            quoted: m
        })

    } catch (error) {
        console.error('Error en traductor:', error.response?.data || error)

        await m.reply('❌ No pude traducir el mensaje. Inténtalo nuevamente.')
    } finally {
        await sock.sendPresenceUpdate('paused', chat).catch(() => {})
    }
}

handler.command = ['traductor', 'translate', 'tr']
handler.help = ['traductor']
handler.tags = ['herramientas']
handler.menu = true

export default handler
