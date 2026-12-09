
import axios from 'axios'
import { generateWAMessageFromContent, proto } from '@whiskeysockets/baileys'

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

        const mensaje = generateWAMessageFromContent(
            m.chat,
            {
                viewOnceMessage: {
                    message: {
                        interactiveMessage: proto.Message.InteractiveMessage.create({
                            body: {
                                text: '⚽ *CRISTIANO RONALDO* 🐐\n\nAquí tienes una imagen de CR7.'
                            },
                            footer: {
                                text: '🐸 PEPE BOT'
                            },
                            header: {
                                title: '⚽ CR7',
                                hasMediaAttachment: true,
                                imageMessage: await (async () => {
                                    const media = await sock.prepareMessageMedia(
                                        { image: { url: ronaldo } },
                                        { upload: sock.waUploadToServer }
                                    )
                                    return media.imageMessage
                                })()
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
            { userJid: sock.user.id, quoted: m }
        )

        await sock.relayMessage(m.chat, mensaje.message, {
            messageId: mensaje.key.id
        })

    } catch (e) {
        console.error('Error en CR7:', e)
        await sock.sendMessage(m.chat, {
            text: '> ❌ No se pudieron obtener imágenes de CR7.'
        }, { quoted: m })
    }
}

handler.command = ['cr7', 'ronaldo']
handler.help = ['cr7']
handler.tags = ['anime']
handler.menu = true

export default handler
