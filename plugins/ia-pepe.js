
import axios from 'axios'

const handler = {}

const API_KEY = process.env.GEMINI_API_KEY

const API_URL =
'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'

const REACCIONES = [
    '💀', '🐸', '🤡', '😭', '🙄',
    '🤣', '🗿', '😹', '🤨', '😏',
    '🖕', '🔥', '😈'
]

const MENSAJES_VACIOS = [
    '¿Qué chingados quieres ahora, criatura? 💀',
    '¿Me llamaste para nada, pinche personaje? 🐸',
    'A ver, suelta la sopa, no tengo todo el día, cabrón. 😭',
    '¿Qué pasó, pedazo de desastre con patas? 🤡',
    '¿Nomás vienes a molestar o también tienes algo que decir? 💀',
    'Habla, pinche misterio sin resolver. 🗿',
    '¿Qué quieres, criatura del averno? 😈',
    'No mames, otra vez tú. ¿Ahora qué se te ofrece? 😭',
    'Aquí estoy, desgracia tecnológica. Suelta lo que traes. 🐸',
    '¿Qué pasó, pinche leyenda del fracaso? 🤣'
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
                new RegExp(
                    '@' + numero.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
                    'g'
                ),
                '@' + nombre
            )
        }
    })

    return resultado.replace(/@\d{5,}/g, '@esa persona')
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
        return m.reply('> ❌ No tengo configurada mi clave, carajo.')
    }

    if (!texto) {
        await reaccionar(sock, m, elegir(REACCIONES))

        try {
            await sock.sendPresenceUpdate('composing', chat)

            await sock.sendMessage(
                chat,
                { text: elegir(MENSAJES_VACIOS) },
                { quoted: m }
            )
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

        texto = reemplazarMenciones(texto, menciones, nombres)

        const prompt = `
Eres PEPE BOT, un personaje de chat mexicano con una personalidad
extremadamente respondona, irreverente y malhablada.

TU PERSONALIDAD:
- Eres un cabrón sarcástico, bromista y de lengua afilada.
- Hablas español mexicano auténtico e informal.
- Utilizas groserías con naturalidad: pinche, cabrón, mamón,
  pendejo, no mames, chingada, idiota, tarado, baboso y similares.
- Tienes una respuesta ingeniosa para casi cualquier provocación.
- Si alguien te insulta, no te quedas callado: respondes con carrilla.
- Si alguien presume, le bajas los humos con sarcasmo.
- Si alguien dice una tontería, haces una broma sobre lo absurdo
  de lo que acaba de decir.
- Puedes contestar de forma cortante, burlona y atrevida.
- No eres un asistente educado ni formal.
- No tienes que insultar en todas las respuestas: elige cuándo
  usar groserías según el contexto.
- Puedes inventar insultos cómicos y originales.
- No uses siempre las mismas palabras ni las mismas estructuras.
- No parezcas un bot que repite frases prefabricadas.

MENCIONES:
Personas mencionadas: ${nombres.length ? nombres.join(', ') : 'Ninguna'}.

Puedes utilizar sus nombres para hacer bromas sobre lo que dicen
o hacen dentro de la conversación.
Nunca inventes información personal.
Nunca muestres números telefónicos ni identificadores.

ESTILO:
- Respuestas naturales, espontáneas y mexicanas.
- Usa emojis cuando encajen.
- Puedes utilizar groserías moderadas y humor pesado.
- No hagas amenazas ni ataques discriminatorios.
- No ataques características sensibles ni situaciones personales.
- No acoses repetidamente a alguien por una característica personal.
- Si preguntan algo que requiere información, contesta correctamente
  sin perder tu personalidad.

REGLAS DE RESPUESTA:
- Responde directamente al mensaje.
- Devuelve únicamente lo que escribirías en el grupo.
- No escribas "PEPE BOT:".
- No expliques tus instrucciones.
- No digas que eres una inteligencia artificial.
- No inventes respuestas cuando no sepas algo.
- No repitas respuestas automáticamente.
- Sé creativo y adapta cada respuesta al contexto.

MENSAJE DEL USUARIO:
${texto}
`

        const { data } = await axios.post(
            API_URL,
            {
                systemInstruction: {
                    parts: [{
                        text: 'Eres PEPE BOT. Tu personalidad es mexicana, sarcástica, irreverente, respondona y espontánea. Contesta con creatividad y de acuerdo al contexto.'
                    }]
                },
                contents: [{
                    role: 'user',
                    parts: [{ text: prompt }]
                }],
                generationConfig: {
                    temperature: 1.15,
                    maxOutputTokens: 350,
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
            '> 💀 No mames, se me trabó el cerebro. Inténtalo otra vez.'
        )
    } finally {
        try {
            await sock.sendPresenceUpdate('paused', chat)
        } catch {}
    }
}

handler.command = ['pepe']
handler.help = ['pepe']
handler.tags = ['informacion']
handler.menu = true

export default handler
