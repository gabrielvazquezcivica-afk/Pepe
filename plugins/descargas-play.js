
import axios from 'axios'
import ytSearch from 'yt-search'

// API principal: Faa
const FAA_API = 'https://api-faa.my.id/faa/ytplay'

// API secundaria: StellarWA
const STELLAR_URL = 'https://api.stellarwa.xyz'
const STELLAR_KEY = 'NekoWare@Stellar'

// Descargar archivo
async function getBuffer(url) {
    const response = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 120000,
        maxContentLength: 50 * 1024 * 1024
    })

    return Buffer.from(response.data)
}

// Descargar mediante Faa
async function descargarFaa(texto) {
    const response = await axios.get(FAA_API, {
        params: { query: texto },
        timeout: 30000
    })

    const data = response.data?.result

    if (!response.data?.status || !data?.mp3) {
        throw new Error('Faa no devolvió el audio')
    }

    return {
        audio: await getBuffer(data.mp3),
        title: data.title || texto,
        thumbnail: data.thumbnail,
        author: data.author || 'Desconocido',
        duration: data.duration_timestamp || ''
    }
}

// Descargar mediante StellarWA
async function descargarStellar(texto) {
    const resultado = await ytSearch(texto)
    const video = resultado.videos?.[0]

    if (!video?.url) {
        throw new Error('No se encontró el video en YouTube')
    }

    const dlEndpoint = `${STELLAR_URL}/dl/ytmp3?url=${encodeURIComponent(video.url)}&key=${encodeURIComponent(STELLAR_KEY)}`

    const response = await fetch(dlEndpoint)
    const resDl = await response.json()

    if (!response.ok || !resDl?.status || !resDl?.data?.dl) {
        throw new Error(`StellarWA respondió HTTP ${response.status}: ${JSON.stringify(resDl)}`)
    }

    return {
        audio: await getBuffer(resDl.data.dl),
        title: video.title || texto,
        thumbnail: video.thumbnail,
        author: video.author?.name || 'Desconocido',
        duration: video.timestamp || ''
    }
}

const handler = {}

handler.run = async (sock, m, args = []) => {
    const texto = args.join(' ').trim()

    if (!texto) {
        return m.reply('🐸 Escribe el nombre de una canción.\n\nEjemplo: .play Mon Laferte')
    }

    await sock.sendMessage(m.chat, {
    react: {
        text: '🔎',
        key: m.key
    }
})

    let resultado

    // Primer intento: Faa
    try {
        resultado = await descargarFaa(texto)
        console.log('[PLAY] Descarga realizada con Faa')
    } catch (error) {
        console.error('[PLAY] Error Faa:', error.message)
    }

    // Segundo intento: StellarWA
    if (!resultado) {
        try {
            resultado = await descargarStellar(texto)
            console.log('[PLAY] Descarga realizada con StellarWA')
        } catch (error) {
            console.error('[PLAY] Error StellarWA:', error.message)
        }
    }

    // Si ambas APIs fallan
    if (!resultado) {
        return m.reply('❌ No se pudo descargar la canción. Ambas APIs fallaron.')
    }

    // Enviar información de la canción
    if (resultado.thumbnail) {
        try {
            await sock.sendMessage(m.chat, {
                image: { url: resultado.thumbnail },
                caption: `🐸 *PEPE PLAY*\n\n🎵 *Título:* ${resultado.title}\n👤 *Autor:* ${resultado.author}\n⏱️ *Duración:* ${resultado.duration}\n\n💚 Enviando audio...`
            }, { quoted: m })
        } catch (error) {
            console.error('[PLAY] Error enviando imagen:', error.message)
        }
    }

    // Enviar audio
    try {
        await sock.sendMessage(m.chat, {
            audio: resultado.audio,
            mimetype: 'audio/mpeg',
            fileName: `${resultado.title}.mp3`,
            ptt: false
        }, { quoted: m })
    } catch (error) {
        console.error('[PLAY] Error enviando audio:', error)
        return m.reply('❌ Se encontró la canción, pero no se pudo enviar.')
    }
}

handler.command = ['play']
handler.help = ['play <canción>']
handler.tags = ['descargas']
handler.menu = true

export default handler
