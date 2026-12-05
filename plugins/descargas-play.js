
import axios from 'axios'

const FAA_API = 'https://api-faa.my.id/faa/ytplay'

const handler = {}

handler.run = async (sock, m, args = []) => {
    const texto = args.join(' ').trim()

    if (!texto) {
        return m.reply('🐸 Escribe el nombre de una canción.\n\nEjemplo: .play Mon Laferte')
    }

    // Reacción de búsqueda
    await sock.sendMessage(m.chat, {
        react: {
            text: '🔎',
            key: m.key
        }
    })

    try {
        // Buscar canción en Faa
        const response = await axios.get(FAA_API, {
            params: { query: texto },
            timeout: 30000
        })

        const data = response.data?.result

        if (!response.data?.status || !data?.mp3) {
            throw new Error('Faa no devolvió el audio')
        }

        // Obtener información de la canción
        const titulo = data.title || 'Desconocido'
        const autor = data.author || 'Desconocido'
        const duracion = data.duration_timestamp || 'Desconocida'
        const vistas = (data.views || 0).toLocaleString('es-MX')
        const publicada = data.published || 'Desconocida'
        const enlace = data.url || 'No disponible'

        // Crear descripción
        const caption = `🐸💚 *PEPE PLAY*

🎵 *Título:* ${titulo}
👤 *Artista:* ${autor}
⏱️ *Duración:* ${duracion}
👁️ *Vistas:* ${vistas}
📅 *Publicado:* ${publicada}

🔗 *Enlace:* ${enlace}

> 🐸 ¡Disfruta tu música con PEPE BOT!`

        // Enviar miniatura e información
        if (data.thumbnail) {
            await sock.sendMessage(m.chat, {
                image: { url: data.thumbnail },
                caption
            }, {
                quoted: m
            })
        } else {
            await m.reply(caption)
        }

        // Descargar audio
        const audioResponse = await axios.get(data.mp3, {
            responseType: 'arraybuffer',
            timeout: 120000,
            maxContentLength: 50 * 1024 * 1024
        })

        const audio = Buffer.from(audioResponse.data)

        // Enviar audio
        await sock.sendMessage(m.chat, {
            audio,
            mimetype: 'audio/mpeg',
            fileName: `${titulo}.mp3`,
            ptt: false
        }, {
            quoted: m
        })

        // Reacción de éxito
        await sock.sendMessage(m.chat, {
            react: {
                text: '✅',
                key: m.key
            }
        })

    } catch (error) {
        console.error('[PLAY] Error Faa:', error.response?.status || error.message)

        // Reacción de error
        await sock.sendMessage(m.chat, {
            react: {
                text: '❌',
                key: m.key
            }
        })

        await m.reply('❌ No se pudo descargar la canción. Intenta más tarde.')
    }
}

handler.command = ['play']
handler.help = ['play <canción>']
handler.tags = ['descargas']
handler.menu = true

export default handler
