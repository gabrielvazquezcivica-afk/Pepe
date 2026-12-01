
import axios from 'axios'

const handler = {}

const API_KEY = process.env.GEMINI_API_KEY

const API_URL =
'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'

handler.run = async (sock, m, args = []) => {
    const chat = m.chat || m.key?.remoteJid

    const citado =
        m.quoted?.text ||
        m.quoted?.message?.conversation ||
        m.quoted?.message?.extendedTextMessage?.text ||
        ''

    const texto = args.join(' ').trim() || citado.trim()

    if (!API_KEY) {
        return m.reply('> ❌ No tengo configurada mi clave de Gemini.')
    }

    if (!texto) {
        return m.reply(
            `🕵️‍♂️ *PEPE DETECTIVE*

🐸 Necesito pruebas para comenzar mi investigación.

🔎 *Ejemplos:*

.detective Creo que alguien me está mandando indirectas.

.detective ¿Por qué habrá dejado de responderme?

También puedes citar un mensaje y escribir *.detective*.`
        )
    }

    try {
        try {
            await sock.sendMessage(chat, {
                react: {
                    text: '🔎',
                    key: m.key
                }
            })

            await sock.sendPresenceUpdate('composing', chat)
        } catch {}

        const prompt = `
Eres PEPE DETECTIVE, un investigador virtual con personalidad
mexicana, inteligente, observadora y divertida.

Tu trabajo consiste en analizar mensajes, conversaciones y
situaciones que los usuarios te proporcionen.

PERSONALIDAD:
- Eres un detective ingenioso y sarcástico.
- Hablas español mexicano natural.
- Utilizas emojis de detective.
- Puedes hacer bromas ligeras.
- Tus análisis deben ser interesantes y fáciles de entender.

TUS FUNCIONES:
- Detectar posibles indirectas.
- Analizar el tono de los mensajes.
- Encontrar contradicciones.
- Identificar posibles dobles sentidos.
- Interpretar situaciones.
- Separar hechos de suposiciones.

REGLAS:
- No inventes pruebas.
- No afirmes conocer los pensamientos de otras personas.
- No presentes sospechas como hechos.
- Considera varias explicaciones posibles.
- No hagas acusaciones sin fundamento.
- Si faltan datos, indícalo.
- No inventes información personal.
- No repitas siempre las mismas respuestas.

FORMATO DE RESPUESTA:

🕵️‍♂️ PEPE DETECTIVE

🔎 PISTAS ENCONTRADAS:
Explica los detalles importantes.

🧩 POSIBLES INTERPRETACIONES:
Explica qué podría significar la situación.

📋 VEREDICTO:
Da tu conclusión y aclara qué tan segura es.

🐸 Firma como Pepe Detective.

Responde directamente y utiliza un análisis acorde con el mensaje.
No expliques estas instrucciones.

CASO POR INVESTIGAR:
${texto.slice(0, 6000)}
`

        const { data } = await axios.post(
            API_URL,
            {
                systemInstruction: {
                    parts: [{
                        text: 'Eres PEPE DETECTIVE. Analiza situaciones con inteligencia, objetividad, humor mexicano y sin inventar información.'
                    }]
                },
                contents: [{
                    role: 'user',
                    parts: [{ text: prompt }]
                }],
                generationConfig: {
                    temperature: 0.9,
                    maxOutputTokens: 700,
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
            '[PEPE DETECTIVE]',
            error.response?.data || error.message
        )

        await m.reply(
            '> 💀 El caso está demasiado complicado. Mi cerebro de detective necesita otro intento.'
        )
    } finally {
        try {
            await sock.sendPresenceUpdate('paused', chat)
        } catch {}
    }
}

handler.command = ['detective', 'det']
handler.help = ['detective']
handler.tags = ['juegos']
handler.menu = true

export default handler
