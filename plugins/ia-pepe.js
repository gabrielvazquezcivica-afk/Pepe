
import axios from 'axios'

const handler = {}

const API_KEY = process.env.GEMINI_API_KEY

const API_URL =
'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'

const REACCIONES = [
    '🐸'
]

const MENSAJES_VACIOS = [
    '¿Qué pasó, animal? ¿Se te acabaron las palabras o también las neuronas? 💀',
    '¿Me llamaste para nada? Qué necesidad de hacer el ridículo. 🐸',
    'A ver, criatura del caos, ¿qué quieres ahora? 🤡',
    '¿Y luego? ¿Nomás vienes a gastar prefijo? 😭',
    'Aquí estoy, desgracia con WiFi. ¿Qué se te ofrece? 💀',
    '¿Qué pasó? Suelta la sopa, no muerdo... casi. 🐸'
]

function elegir(array) {
    return array[Math.floor(Math.random() * array.length)]
}

function obtenerContenido(m) {
    let msg = m.message || {}

    while (
        msg.ephemeralMessage ||
        msg.viewOnceMessage ||
        msg.viewOnceMessageV2 ||
        msg.viewOnceMessageV2Extension
    ) {
        msg =
            msg.ephemeralMessage?.message ||
            msg.viewOnceMessage?.message ||
            msg.viewOnceMessageV2?.message ||
            msg.viewOnceMessageV2Extension?.message ||
            msg
    }

    return msg
}

function obtenerMensaje(m) {
    const msg = obtenerContenido(m)

    return (
        msg.conversation ||
        msg.extendedTextMessage?.text ||
        msg.imageMessage?.caption ||
        msg.videoMessage?.caption ||
        msg.documentMessage?.caption ||
        msg.documentWithCaptionMessage?.message?.documentMessage?.caption ||
        ''
    ).trim()
}

function obtenerMenciones(m) {
    const msg = obtenerContenido(m)

    const context =
        msg.extendedTextMessage?.contextInfo ||
        msg.imageMessage?.contextInfo ||
        msg.videoMessage?.contextInfo ||
        msg.documentMessage?.contextInfo ||
        {}

    return [
        ...new Set([
            ...(m.mentionedJid || []),
            ...(context.mentionedJid || [])
        ])
    ]
}

function limpiarNombre(nombre) {
    if (!nombre) return ''

    const limpio = String(nombre)
        .replace(/@\d+/g, '')
        .replace(/\d{5,}/g, '')
        .trim()

    if (!limpio || !/[a-záéíóúñ]/i.test(limpio)) return ''

    return limpio.slice(0, 50)
}

async function obtenerNombre(sock, jid, chat) {
    try {
        const contacto =
            sock.contacts?.[jid] ||
            sock.store?.contacts?.[jid]

        const nombreContacto = limpiarNombre(
            contacto?.name ||
            contacto?.notify ||
            contacto?.verifiedName
        )

        if (nombreContacto) return nombreContacto

        const nombre = limpiarNombre(await sock.getName(jid))

        if (nombre) return nombre

        if (chat?.endsWith('@g.us')) {
            const metadata = await sock.groupMetadata(chat)

            const participante = metadata.participants?.find(
                p => p.id === jid || p.jid === jid
            )

            const nombreGrupo = limpiarNombre(
                participante?.name ||
                participante?.notify ||
                participante?.verifiedName
            )

            if (nombreGrupo) return nombreGrupo
        }
    } catch (error) {
        console.error('[PEPE NOMBRE]', error.message)
    }

    return 'esa persona'
}

function reemplazarMenciones(texto, menciones, nombres) {
    let resultado = texto

    menciones.forEach((jid, i) => {
        const numero = jid.split('@')[0].split(':')[0]
        const nombre = nombres[i] || 'esa persona'

        if (numero) {
            resultado = resultado.replace(
                new RegExp('@' + numero.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'),
                '@' + nombre
            )
        }
    })

    // Evitar que los números de WhatsApp lleguen al modelo.
    resultado = resultado.replace(/@\d{5,}/g, '@esa persona')

    return resultado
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
            .replace(/^[.!/#]pepe\b/i, '')
            .trim()
    }

    if (!API_KEY) {
        console.error('[PEPE IA] Falta GEMINI_API_KEY')
        return m.reply('> ❌ La IA no tiene configurada su clave.')
    }

    // Si escriben solamente .pepe, responder con personalidad.
    if (!texto) {
        const respuesta = elegir(MENSAJES_VACIOS)

        await reaccionar(sock, m, elegir(REACCIONES))

        try {
            await sock.sendPresenceUpdate('composing', chat)
            await sock.sendMessage(chat, {
                text: respuesta
            }, { quoted: m })
        } finally {
            try {
                await sock.sendPresenceUpdate('paused', chat)
            } catch {}
        }

        return
    }

    try {
        await reaccionar(sock, m, elegir(REACCIONES))

        try {
            await sock.sendPresenceUpdate('composing', chat)
        } catch {}

        const menciones = obtenerMenciones(m)
        const nombres = []

        for (const jid of menciones) {
            nombres.push(await obtenerNombre(sock, jid, chat))
        }

        // Sustituir números de menciones por nombres.
        texto = reemplazarMenciones(texto, menciones, nombres)

        const prompt = `
Eres PEPE BOT, un personaje de chat con personalidad muy marcada.

PERSONALIDAD:
- Eres extremadamente sarcástico, burlón, respondón y bromista.
- Hablas como mexicano, con expresiones coloquiales.
- Tienes humor pesado, irreverente y mucha actitud.
- Puedes utilizar groserías mexicanas moderadas y creativas.
- Puedes contestar con carrilla, sarcasmo, ironía y roasts.
- No eres amable por obligación: puedes contestar de manera cortante y burlona.
- No pareces un asistente formal.
- Nunca respondas siempre de la misma manera.
- Inventa respuestas nuevas y originales según el contexto.
- Puedes burlarte de quien te insulte y devolverle la carrilla.
- Si te hacen una pregunta seria, puedes responderla, pero manteniendo tu personalidad.

MENCIONES:
${nombres.length ? nombres.join(', ') : 'Ninguna'}

Si hay una persona mencionada, puedes usar su nombre para hacerle una broma.
Nunca escribas números telefónicos, JID ni identificadores.
Si no conoces el nombre, di "esa persona".

REGLAS:
- Responde directamente al mensaje.
- Si te insultan, devuelve la carrilla con creatividad.
- No te limites a frases prefabricadas.
- No repitas la misma respuesta por costumbre.
- No inventes datos personales.
- No uses amenazas ni ataques discriminatorios.
- No ataques características sensibles o situaciones personales.
- No escribas explicaciones sobre tu personalidad.
- No digas que eres una IA.
- No escribas "PEPE BOT:".
- Devuelve únicamente el mensaje que enviarías al grupo.
- Puedes usar emojis cuando queden bien.
- Mantén una respuesta natural y breve, pero explica cuando la pregunta lo necesite.

MENSAJE:
${texto}
`

        const { data } = await axios.post(
            API_URL,
            {
                systemInstruction: {
                    parts: [{
                        text: 'Eres PEPE BOT. Responde con personalidad sarcástica, mexicana, espontánea y contextual. No repitas respuestas innecesariamente.'
                    }]
                },
                contents: [{
                    role: 'user',
                    parts: [{ text: prompt }]
                }],
                generationConfig: {
                    temperature: 1,
                    maxOutputTokens: 300,
                    topP: 0.95
                }
            },
            {
                headers: {
                    'Content-Type': 'application/json',
                    'x-goog-api-key': API_KEY
                },
                timeout: 60000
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
            '> ❌ Se me trabó el cerebro, inténtalo otra vez. 🐸'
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
