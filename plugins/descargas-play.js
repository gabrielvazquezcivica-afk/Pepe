
import axios from 'axios'

const API_URL = 'https://api-faa.my.id/faa/ytplay'

const handler = {}

handler.run = async (sock, m, args = []) => {
    const chat = m.chat || m.key?.remoteJid
    const texto = args.join(' ').trim()

    if (!texto) {
        return sock.sendMessage(chat, {
            text:
                '> 🐸 *PEPE BOT — PLAY*\n\n' +
                '> 🎵 Escribe el nombre de una canción.\n\n' +
                '> 📌 Ejemplo: .play IMU Jorge Cuellar'
        }, { quoted: m })
    }

    let fase = 'Búsqueda en API'

    await sock.sendMessage(chat, {
        react: { text: '🔎', key: m.key }
    }).catch(() => {})

    try {
        // 1. Buscar canción
        const response = await axios.get(API_URL, {
            params: { query: texto },
            timeout: 60000,
            headers: { Accept: 'application/json' }
        })

        const data = response.data
        const song = data?.result

        if (!data?.status || !song) {
            throw new Error('La API no encontró la canción.')
        }

        if (!song.mp3) {
            throw new Error('La API no proporcionó el enlace MP3.')
        }

        const titulo = String(song.title || 'Cancion')
            .replace(/[\\/:*?"<>|]/g, '')
            .replace(/[\r\n]/g, ' ')
            .slice(0, 90)

        const caption =
            '> 🐸 *PEPE BOT — PLAY*\n\n' +
            `> 🎵 *Título:* ${song.title || 'Desconocido'}\n` +
            `> 👤 *Autor:* ${song.author || 'Desconocido'}\n` +
            `> ⏱️ *Duración:* ${song.duration_timestamp || song.duration || 'Desconocida'}\n` +
            `> 👁️ *Vistas:* ${Number(song.views || 0).toLocaleString('es-MX')}\n` +
            `> 🔗 *YouTube:* ${song.url || 'No disponible'}\n\n` +
            '> 📥 Descargando audio...'

        // 2. Descargar miniatura (opcional)
        fase = 'Descarga de miniatura'

        if (song.thumbnail) {
            try {
                const thumb = await axios.get(song.thumbnail, {
                    responseType: 'arraybuffer',
                    timeout: 30000
                })

                await sock.sendMessage(chat, {
                    image: Buffer.from(thumb.data),
                    caption
                }, { quoted: m })

            } catch (error) {
                console.log('[PEPE PLAY] Miniatura no disponible:', error.message)

                await sock.sendMessage(chat, {
                    text: caption
                }, { quoted: m })
            }
        } else {
            await sock.sendMessage(chat, {
                text: caption
            }, { quoted: m })
        }

        // 3. Descargar MP3
        fase = 'Descarga del MP3'

        const audioResponse = await axios.get(song.mp3, {
            responseType: 'arraybuffer',
            timeout: 120000,
            maxContentLength: 50 * 1024 * 1024,
            headers: {
                Accept: 'audio/mpeg, audio/*, */*'
            }
        })

        const audioBuffer = Buffer.from(audioResponse.data)

        if (!audioBuffer.length) {
            throw new Error('El archivo de audio está vacío.')
        }

        // 4. Enviar audio a WhatsApp
        fase = 'Envío del audio por WhatsApp'

        await sock.sendMessage(chat, {
            audio: audioBuffer,
            mimetype: 'audio/mpeg',
            fileName: `${titulo}.mp3`,
            ptt: false
        }, { quoted: m })

        // 5. Confirmar
        await sock.sendMessage(chat, {
            react: { text: '✅', key: m.key }
        }).catch(() => {})

    } catch (error) {
        console.error(
            `[PEPE PLAY] Error durante: ${fase}`,
            error.response?.status || '',
            error.response?.data || error.message
        )

        await sock.sendMessage(chat, {
            react: { text: '❌', key: m.key }
        }).catch(() => {})

        await sock.sendMessage(chat, {
            text:
                '> ❌ *PEPE PLAY — ERROR*\n\n' +
                `> 📍 *Fase:* ${fase}\n` +
                `> 📡 *Código:* ${error.response?.status || 'Sin código HTTP'}\n` +
                `> 📝 *Detalle:* ${error.message || 'Error desconocido'}\n\n` +
                '> 🐸 Inténtalo nuevamente.'
        }, { quoted: m }).catch(() => {})
    }
}

handler.command = ['play']
handler.help = ['play <nombre de canción>']
handler.tags = ['descargas']
handler.menu = true

export default handler
