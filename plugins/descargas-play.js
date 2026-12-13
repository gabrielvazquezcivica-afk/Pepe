
import axios from 'axios'

const FAA_API = 'https://api-faa.my.id/faa/ytplay'

const reaccionar = async (sock, m, emoji) => {
    try {
        await sock.sendMessage(m.chat, {
            react: {
                text: emoji,
                key: m.key
            }
        })
    } catch {}
}

const limpiarNombre = (texto) => {
    return String(texto || 'PEPE-PLAY')
        .replace(/[\\/:*?"<>|]/g, '')
        .slice(0, 80)
}

const formatoDuracion = (segundos) => {
    const total = Number(segundos) || 0
    const minutos = Math.floor(total / 60)
    const resto = total % 60

    return `${minutos}:${String(resto).padStart(2, '0')}`
}

const handler = {}

handler.run = async (sock, m, args = []) => {
    const texto = args.join(' ').trim()

    if (!texto) {
        return m.reply(
            '🐸 Escribe el nombre de una canción.\n\n' +
            'Ejemplo: .play Mon Laferte'
        )
    }

    try {
        await reaccionar(sock, m, '🔎')

        const response = await axios.get(FAA_API, {
            params: {
                query: texto
            },
            timeout: 30000
        })

        const data = response.data?.result

        if (!response.data?.status || !data?.mp3) {
            await reaccionar(sock, m, '❌')
            return m.reply('❌ No encontré esa canción.')
        }

        const titulo = data.title || 'Desconocido'
        const autor = data.author || 'Desconocido'
        const duracion = formatoDuracion(data.duration_timestamp)
        const vistas = data.views || 'Desconocidas'
        const publicada = data.published || 'Desconocida'
        const enlace = data.url || ''
        const miniatura = data.thumbnail

        const caption = `🐸 𝐏𝐄𝐏𝐄 𝐏𝐋𝐀𝐘 💚

🎶 ${titulo}

👤 Aꭇƚı𝗌ƚ⍺: ${autor}
⏱️ ᗪuꭇ⍺ᥴıóɴ: ${duracion}
👁️ ᐯı𝗌ƚ⍺𝗌: ${vistas}
📆 ᑭuᑲƖıᥴ⍺ᥴıóɴ: ${publicada}

🔗 ${enlace}

🎧 ¡ᗪı𝗌fꭇuƚ⍺ ƚu ᥴ⍺ɴᥴıóɴ!

> 💚 ᗪᥱ𝗌ᥴ⍺ꭇg⍺𝗌 ᥴoɴ ᑭEᑭE ᗷOT.`

        if (miniatura) {
            await sock.sendMessage(m.chat, {
                image: { url: miniatura },
                caption
            }, {
                quoted: m
            })
        } else {
            await sock.sendMessage(m.chat, {
                text: caption
            }, {
                quoted: m
            })
        }

        const audioResponse = await axios.get(data.mp3, {
            responseType: 'arraybuffer',
            timeout: 120000
        })

        const audio = Buffer.from(audioResponse.data)

        await sock.sendMessage(m.chat, {
            audio,
            mimetype: 'audio/mpeg',
            fileName: `${limpiarNombre(titulo)}.mp3`
        }, {
            quoted: m
        })

        await reaccionar(sock, m, '✅')

    } catch (error) {
        console.error('Error en PEPE PLAY:', error)

        await reaccionar(sock, m, '❌')

        await m.reply(
            '❌ Ocurrió un error al buscar o descargar la canción.'
        )
    }
}

handler.command = ['play']
handler.help = ['play <canción>']
handler.tags = ['descargas']
handler.menu = true

export default handler
