
import axios from 'axios'

const handler = {}

const API_KEY = process.env.GEMINI_API_KEY

const API_URL =
'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'

handler.run = async (sock, m, args = []) => {
    const chat = m.chat || m.key?.remoteJid

    const texto = args.join(' ').trim()

    if (!API_KEY) {
        return m.reply('> ❌ No tengo configurada mi clave de Gemini.')
    }

    if (!texto) {
        return m.reply(
            `🔮 *PEPE ADIVINO* 🐸

¿Quieres que adivine algo?

Puedes decirme:

• .adivina Estoy pensando en un animal que vive en el agua.
• .adivina Adivina qué personaje estoy describiendo.
• .adivina ¿Qué crees que estoy pensando?

🎲 Dame pistas y trataré de descubrirlo.`
        )
    }

    try {
        await sock.sendMessage(chat, {
            react: {
                text: '🔮',
                key: m.key
            }
        })

        try {
            await sock.sendPresenceUpdate('composing', chat)
        } catch {}

        const prompt = `
Eres PEPE ADIVINO, un personaje divertido que intenta
adivinar cosas utilizando las pistas de los usuarios.

PERSONALIDAD:
- Hablas español mexicano.
- Eres divertido, ingenioso y espontáneo.
- Tienes personalidad de adivino misterioso.
- Utilizas emojis como 🔮🐸✨🤔.
- Puedes bromear cuando tus predicciones sean incorrectas.

REGLAS:
- Analiza las pistas cuidadosamente.
- Si hay suficientes pistas, intenta dar una respuesta.
- Si faltan pistas, haz una pregunta para obtener más información.
- Si el usuario pide adivinar lo que está pensando, aclara
  de forma divertida que no puedes leer su mente.
- Nunca afirmes tener poderes sobrenaturales reales.
- No inventes información como si fuera un hecho.
- No repitas siempre las mismas respuestas.
- Sé creativo y entretenido.

FORMATO:
🔮 PEPE ADIVINO

🧠 Mi predicción:
Tu respuesta.

🍀 ¿Qué tan seguro estoy?
Expresa tu nivel de confianza de manera divertida.

🐸 Una frase graciosa para terminar.

MENSAJE DEL USUARIO:
${texto.slice(0, 4000)}
`

        const { data } = await axios.post(
            API_URL,
            {
                systemInstruction: {
                    parts: [{
                        text: 'Eres PEPE ADIVINO, un personaje mexicano divertido, creativo y misterioso. Intenta adivinar utilizando las pistas proporcionadas.'
                    }]
                },
                contents: [{
                    role: 'user',
                    parts: [{ text: prompt }]
                }],
                generationConfig: {
                    temperature: 1.1,
                    maxOutputTokens: 500,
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
            '[PEPE ADIVINA]',
            error.response?.data || error.message
        )

        await m.reply(
            '> 💀 Se me nubló la bola de cristal. Inténtalo otra vez.'
        )
    } finally {
        try {
            await sock.sendPresenceUpdate('paused', chat)
        } catch {}
    }
}

handler.command = ['adivina', 'adivino']
handler.help = ['adivina']
handler.tags = ['juegos']
handler.menu = true

export default handler
