
import axios from 'axios'

const handler = {}

const API_URL = 'https://api.lempi.lat/ai/deepseek'

const REACCIONES = [
    '💀', '🐸', '🤡', '😭', '🙄',
    '🤣', '🗿', '😹', '🤨', '👎'
]

handler.run = async (sock, m, args = []) => {
    const chat = m.chat || m.key?.remoteJid

    const texto = (
        args.join(' ') ||
        m.text ||
        m.body ||
        ''
    ).trim()

    if (!texto) {
        return m.reply(
            '> 🐸 ¿Qué quieres que te responda, criatura?'
        )
    }

    try {
        // Reacción al mensaje.
        const reaccion = REACCIONES[
            Math.floor(Math.random() * REACCIONES.length)
        ]

        await sock.sendMessage(chat, {
            react: {
                text: reaccion,
                key: m.key
            }
        })

        // Mostrar escribiendo.
        await sock.sendPresenceUpdate('composing', chat)

        const prompt =
            `Tu nombre es PEPE BOT. Eres un bot con una personalidad ` +
            `sarcástica, burlona, provocadora y muy divertida. ` +
            `Responde siempre en español mexicano informal. ` +
            `Puedes usar bromas, ironía, respuestas ingeniosas y ` +
            `burlas amistosas. No seas demasiado formal ni robótico. ` +
            `Adapta cada respuesta al mensaje recibido. ` +
            `No repitas frases innecesariamente. ` +
            `No inventes que conoces información personal del usuario. ` +
            `Evita amenazas, discriminación e insultos extremos. ` +
            `Responde de forma natural y relativamente breve.\n\n` +
            `Mensaje del usuario: ${texto}`

        const { data } = await axios.get(API_URL, {
            params: {
                q: prompt
            },
            timeout: 60000
        })

        const respuesta =
            data?.resultado?.respuesta ||
            data?.respuesta ||
            data?.result?.response

        if (!data?.status || !respuesta) {
            throw new Error('La API no devolvió una respuesta válida.')
        }

        await sock.sendMessage(
            chat,
            {
                text: `> 🐸 *PEPE BOT*\n\n${respuesta}`
            },
            { quoted: m }
        )

    } catch (error) {
        console.error('[PEPE IA]', error)

        await m.reply(
            '> ❌ No pude responder en este momento. Inténtalo nuevamente.'
        )
    } finally {
        try {
            await sock.sendPresenceUpdate('paused', chat)
        } catch {}
    }
}

handler.command = ['pepe']
handler.help = ['pepe <mensaje>']
handler.tags = ['ia']
handler.menu = true

export default handler
