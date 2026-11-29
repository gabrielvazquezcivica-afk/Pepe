
import axios from 'axios'

const handler = {}

const API_KEY = process.env.GEMINI_API_KEY

const API_URL =
'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'

const REACCIONES = [
    '💀', '🐸', '🤡', '😭', '🙄',
    '🤣', '🗿', '😹', '🤨', '😏'
]

function obtenerMensaje(m) {
    let msg = m.message || {}

    while (
        msg.ephemeralMessage ||
        msg.viewOnceMessage ||
        msg.viewOnceMessageV2
    ) {
        msg =
            msg.ephemeralMessage?.message ||
            msg.viewOnceMessage?.message ||
            msg.viewOnceMessageV2?.message ||
            msg
    }

    return (
        msg.conversation ||
        msg.extendedTextMessage?.text ||
        msg.imageMessage?.caption ||
        msg.videoMessage?.caption ||
        ''
    ).trim()
}

function obtenerMenciones(m) {
    let msg = m.message || {}

    while (
        msg.ephemeralMessage ||
        msg.viewOnceMessage ||
        msg.viewOnceMessageV2
    ) {
        msg =
            msg.ephemeralMessage?.message ||
            msg.viewOnceMessage?.message ||
            msg.viewOnceMessageV2?.message ||
            msg
    }

    const context =
        msg.extendedTextMessage?.contextInfo ||
        msg.imageMessage?.contextInfo ||
        msg.videoMessage?.contextInfo ||
        {}

    return [
        ...new Set([
            ...(m.mentionedJid || []),
            ...(context.mentionedJid || [])
        ])
    ]
}

async function obtenerNombre(sock, jid) {
    try {
        const nombre = await sock.getName(jid)
        if (nombre && nombre !== jid) return nombre
    } catch {}

    return jid.split('@')[0].split(':')[0]
}

async function reaccionar(sock, m, emoji) {
    try {
        await sock.sendMessage(m.chat, {
            react: {
                text: emoji,
                key: m.key
            }
        })
    } catch {}
}

handler.run = async (sock, m, args = []) => {
    const chat = m.chat || m.key?.remoteJid

    let texto = args.join(' ').trim()

    if (!texto) {
        texto = obtenerMensaje(m)
        texto = texto.replace(/^[.!/#]pepe\b/i, '').trim()
    }

    if (!texto) {
        return
    }

    if (!API_KEY) {
        console.error('[PEPE IA] Falta GEMINI_API_KEY')
        return m.reply('> ❌ La IA no tiene configurada su clave.')
    }

    try {
        const emoji =
            REACCIONES[Math.floor(Math.random() * REACCIONES.length)]

        await reaccionar(sock, m, emoji)

        // Mostrar que PEPE BOT está escribiendo.
        try {
            await sock.sendPresenceUpdate('composing', chat)
        } catch {}

        const menciones = obtenerMenciones(m)
        const nombres = []

        for (const jid of menciones) {
            nombres.push(await obtenerNombre(sock, jid))
        }

        const prompt = `
Eres PEPE BOT, un personaje conversacional con personalidad propia.

PERSONALIDAD:
- Sarcástico, bromista, burlón e ingenioso.
- Hablas español mexicano informal.
- Tienes respuestas espontáneas y naturales.
- Puedes usar ironía, humor y bromas amistosas.
- Puedes hacer roasts ligeros sin ser cruel.
- No eres formal ni robótico.
- Adapta cada respuesta al contexto.
- No repitas frases innecesariamente.

PERSONAS MENCIONADAS:
${nombres.length ? nombres.join(', ') : 'Ninguna'}

Cuando mencionen a una persona, puedes utilizar su nombre
en una broma relacionada con la conversación.
No inventes información personal sobre ella.

REGLAS:
- Devuelve únicamente lo que dirías en el chat.
- No escribas "PEPE BOT:".
- No agregues introducciones ni explicaciones.
- No digas que eres una inteligencia artificial.
- Evita amenazas, discriminación y ataques extremos.
- Mantén las respuestas naturales y relativamente breves.

MENSAJE DEL USUARIO:
${texto}
`

        const { data } = await axios.post(
            API_URL,
            {
                systemInstruction: {
                    parts: [
                        {
                            text: 'Eres PEPE BOT. Sigue las instrucciones de personalidad y responde únicamente al mensaje recibido.'
                        }
                    ]
                },
                contents: [
                    {
                        role: 'user',
                        parts: [{ text: prompt }]
                    }
                ],
                generationConfig: {
                    temperature: 0.95,
                    maxOutputTokens: 350
                }
            },
            {
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': API_KEY
                },
                timeout: 12000
            }
        )

        const respuesta = data?.candidates?.[0]?.content?.parts
            ?.map(p => p.text || '')
            .join('')
            .trim()

        if (!respuesta) {
            throw new Error(
                data?.promptFeedback?.blockReason ||
                'Gemini no devolvió una respuesta.'
            )
        }

        // Enviar solamente la respuesta de PEPE.
        await sock.sendMessage(
            chat,
            { text: respuesta },
            { quoted: m }
        )

    } catch (error) {
        console.error(
            '[PEPE IA]',
            error.response?.data || error.message
        )

        await m.reply(
            '> ❌ PEPE no pudo responder. Inténtalo nuevamente.'
        )
    } finally {
        try {
            await sock.sendPresenceUpdate('paused', chat)
        } catch {}
    }
}

handler.command = ['pepe']
handler.help = ['pepe']
handler.tags = ['ia']
handler.menu = true

export default handler
