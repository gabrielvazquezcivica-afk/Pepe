
import axios from 'axios'

const API_KEY = process.env.GEMINI_API_KEY

const API_URL = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent'

const handler = {}

handler.run = async (sock, m, args = []) => {
    const chat = m.chat || m.key?.remoteJid
    const texto = args.join(' ').trim()

    if (!texto) {
        return m.reply(
            '🌹 *PEPE POETA* 🐸\n\n' +
            'Dime sobre qué quieres que escriba tu poema.\n\n' +
            '✨ *Ejemplos:*\n' +
            '• .poema sobre un amor imposible\n' +
            '• .poema para alguien que extraño\n' +
            '• .poema de una despedida\n' +
            '• .poema sobre la amistad\n' +
            '• .poema triste pero hermoso\n' +
            '• .poema para dedicar'
        )
    }

    if (!API_KEY) {
        return m.reply('❌ No está configurada la API KEY de Gemini.')
    }

    try {
        await sock.sendMessage(chat, {
            react: {
                text: '🌹',
                key: m.key
            }
        })

        await sock.sendPresenceUpdate('composing', chat)

        const response = await axios.post(
            API_URL,
            {
                systemInstruction: {
                    parts: [{
                        text: `Eres PEPE POETA, el poeta oficial de PEPE BOT.

Tu especialidad es crear poemas originales, hermosos, profundos y emotivos.

REGLAS:
- Escribe poemas completamente originales.
- Adapta el estilo al sentimiento y tema solicitado.
- Puedes crear poemas románticos, tristes, alegres, nostálgicos, de amistad o reflexión.
- Utiliza metáforas, rimas y versos cuando encajen.
- No copies poemas de autores ni canciones existentes.
- No expliques el poema, simplemente entrégalo.
- Pon un título creativo.
- Usa emojis con moderación.
- Responde siempre en español, salvo que te pidan otro idioma.
- Haz que cada poema tenga personalidad y no parezca una plantilla.`
                    }]
                },
                contents: [{
                    role: 'user',
                    parts: [{
                        text: `Escribe un poema original sobre: ${texto}`
                    }]
                }],
                generationConfig: {
                    temperature: 1,
                    maxOutputTokens: 900,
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

        const poema = response.data?.candidates?.[0]?.content?.parts
            ?.map(p => p.text || '')
            .join('')
            .trim()

        if (!poema) {
            throw new Error('Gemini no generó ningún poema.')
        }

        await sock.sendMessage(chat, {
            text: `🌹 *PEPE POETA* 🐸\n\n${poema}\n\n💚 _Un poema creado especialmente para ti._`,
            quoted: m
        })

    } catch (error) {
        console.error('Error en comando poema:', error.response?.data || error)

        await m.reply(
            '❌ No pude crear tu poema en este momento. Inténtalo nuevamente.'
        )
    } finally {
        await sock.sendPresenceUpdate('paused', chat).catch(() => {})
    }
}

handler.command = ['poema', 'poemas']
handler.help = ['poema']
handler.tags = ['frases']
handler.menu = true

export default handler
