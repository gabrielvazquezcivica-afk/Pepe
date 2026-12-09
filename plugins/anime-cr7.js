
import axios from 'axios'
import {
    proto,
    generateWAMessageFromContent,
    prepareWAMessageMedia
} from '@whiskeysockets/baileys'

const handler = {}

handler.run = async (sock, m) => {
    try {
        const { data } = await axios.get(
            'https://raw.githubusercontent.com/davidprospero123/api-anime/main/BOT-JSON/CristianoRonaldo.json'
        )

        if (!Array.isArray(data) || !data.length) {
            throw new Error('No hay imágenes disponibles')
        }

        const ronaldo = data[Math.floor(Math.random() * data.length)]

        const media = await prepareWAMessageMedia(
            { image: { url: ronaldo } },
            { upload: sock.waUploadToServer }
        )

        const mensaje = generateWAMessageFromContent(
            m.chat,
            {
                viewOnceMessage: {
                    message: {
                        interactiveMessage: proto.Message.InteractiveMessage.create({
                            header: {
                                title: '⚽ CRISTIANO RONALDO',
                                hasMediaAttachment: true,
                                imageMessage: media.imageMessage
                            },
                            body: {
                                text: '🐐 *CR7*\n\n⚽ Cristiano Ronaldo'
                            },
                            footer: {
                                text: '🐸 PEPE BOT'
                            },
                            nativeFlowMessage: {
                                buttons: [
                                    {
                                        name: 'quick_reply',
                                        buttonParamsJson: JSON.stringify({
                                            display_text: '⚽ Ver más',
                                            id: '.cr7'
                                        })
                                    }
                                ]
                            }
                        })
                    }
                }
            },
            {
                userJid: sock.user.id,
                quoted: m
            }
        )

        await sock.relayMessage(m.chat, mensaje.message, {
            messageId: mensaje.key.id
        })

    } catch (e) {
        console.error('Error en CR7:', e)
        await sock.sendMessage(m.chat, {
            text: '> ❌ Error al obtener la imagen de CR7.'
        }, { quoted: m })
    }
}

handler.command = ['cr7', 'ronaldo']
handler.help = ['cr7']
handler.tags = ['anime']
handler.menu = true

export default handler
