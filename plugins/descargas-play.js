
import axios from 'axios'
import ytSearch from 'yt-search'

// API principal: Faa
const FAA_API = 'https://api-faa.my.id/faa/ytplay'

// API secundaria: StellarWA
const STELLAR_API = 'https://api.stellarwa.xyz'
const STELLAR_KEY = 'NekoWare@Stellar'

// Descargar audio
async function descargarAudio(url) {
    const response = await axios.get(url, {
        responseType: 'arraybuffer',
        timeout: 120000,
        maxContentLength: 50 * 1024 * 1024
    })

    return Buffer.from(response.data)
}

// Buscar y descargar con Faa
async function usarFaa(texto) {
    const response = await axios.get(FAA_API, {
        params: { query: texto },
        timeout: 30000
    })

    const data = response.data?.result

    if (!response.data?.status || !data?.mp3) {
        throw new Error('Faa no devolvió el MP3')
    }

    return {
        audio: await descargarAudio(data.mp3),
        title: data.title || texto
    }
}

// Buscar y descargar con StellarWA
async function usarStellar(texto) {
    const resultado = await ytSearch(texto)
    const video = resultado.videos?.[0]

    if (!video?.url) {
        throw new Error('No se encontró la canción')
    }

    const response = await axios.get(`${STELLAR_API}/dl/ytmp3`, {
        params: {
            url: video.url,
            key: STELLAR_KEY
        },
        timeout: 60000
    })

    const descarga = response.data?.data?.dl

    if (!response.data?.status || !descarga) {
        throw new Error('StellarWA no devolvió el MP3')
    }

    return {
        audio: await descargarAudio(descarga),
        title: video.title || texto
    }
}

const handler = {}

handler.run = async (sock, m, args = []) => {
    const texto = args.join(' ').trim()

    if (!texto) {
        return m.reply('🐸 Escribe el nombre de una canción.\n\nEjemplo: .play Mon Laferte')
    }

    await m.reply('🐸💚 Buscando tu canción...')

    let resultado

    // Primer intento: Faa
    try {
        resultado = await usarFaa(texto)
    } catch (error) {
        console.error('[PLAY] Error Faa:', error.message)
    }

    // Segundo intento: StellarWA
    if (!resultado) {
        try {
            resultado = await usarStellar(texto)
        } catch (error) {
            console.error('[PLAY] Error StellarWA:', error.message)
        }
    }

    // Si ambas APIs fallan
    if (!resultado) {
        return m.reply('❌ No se pudo descargar la canción. Intenta nuevamente.')
    }

    // Enviar audio
    try {
        await sock.sendMessage(m.chat, {
            audio: resultado.audio,
            mimetype: 'audio/mpeg',
            fileName: `${resultado.title}.mp3`,
            ptt: false
        }, {
            quoted: m
        })
    } catch (error) {
        console.error('[PLAY] Error enviando audio:', error)
        return m.reply('❌ No se pudo enviar el audio.')
    }
}

handler.command = ['play']
handler.help = ['play <canción>']
handler.tags = ['descargas']
handler.menu = true

export default handler
