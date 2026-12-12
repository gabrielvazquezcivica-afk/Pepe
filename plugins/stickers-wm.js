
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import webp from 'node-webpmux'

import {
    downloadContentFromMessage,
    prepareWAMessageMedia,
    proto
} from '@whiskeysockets/baileys'

const handler = {}

function unwrapMessage(message) {
    let msg = message

    while (msg) {
        if (msg.ephemeralMessage) {
            msg = msg.ephemeralMessage.message
        } else if (msg.viewOnceMessage) {
            msg = msg.viewOnceMessage.message
        } else if (msg.viewOnceMessageV2) {
            msg = msg.viewOnceMessageV2.message
        } else if (msg.documentWithCaptionMessage) {
            msg = msg.documentWithCaptionMessage.message
        } else {
            break
        }
    }

    return msg || {}
}

function obtenerStickerCitado(m) {
    const context =
        m.msg?.contextInfo ||
        m.message?.extendedTextMessage?.contextInfo ||
        m.message?.imageMessage?.contextInfo ||
        {}

    if (!context.quotedMessage) return null

    const quoted = unwrapMessage(context.quotedMessage)

    const wrapper = quoted.audioStickerMessage?.message
    const contenido = wrapper?.message || wrapper || quoted

    const mensajeSticker =
        contenido.stickerMessage ||
        quoted.stickerMessage

    if (!mensajeSticker) return null

    return {
        sticker: mensajeSticker,
        audio: mensajeSticker.audioMessage || null,
        key: {
            remoteJid: m.chat,
            id: context.stanzaId,
            participant: context.participant
        }
    }
}

function crearExif(texto, id) {
    const exifData = {
        'sticker-pack-id': `pepe-${id}`,
        'sticker-pack-name': texto,
        'sticker-pack-publisher': '',
        emojis: ['🐸']
    }

    const json = Buffer.from(
        JSON.stringify(exifData),
        'utf-8'
    )

    return Buffer.concat([
        Buffer.from([
            0x49, 0x49, 0x2A, 0x00,
            0x08, 0x00, 0x00, 0x00
        ]),
        Buffer.from([0x01, 0x00]),
        Buffer.from([0x41, 0x57, 0x07, 0x00]),
        Buffer.from([
            json.length & 0xff,
            (json.length >> 8) & 0xff,
            (json.length >> 16) & 0xff,
            (json.length >> 24) & 0xff
        ]),
        Buffer.from([0x16, 0x00, 0x00, 0x00]),
        json
    ])
}

async function descargarSticker(sticker) {
    const stream = await downloadContentFromMessage(
        sticker,
        'sticker'
    )

    const chunks = []

    for await (const chunk of stream) {
        chunks.push(chunk)
    }

    return Buffer.concat(chunks)
}

async function enviarStickerNormal(sock, chat, buffer, quoted) {
    await sock.sendMessage(
        chat,
        { sticker: buffer },
        { quoted }
    )
}

async function enviarStickerSonido(sock, chat, buffer, audio, quoted) {
    const prepared = await prepareWAMessageMedia(
        {
            sticker: buffer,
            isAnimated: true
        },
        {
            upload: sock.waUploadToServer
        }
    )

    const sticker = prepared.stickerMessage

    if (!sticker?.url || !sticker?.fileSha256) {
        throw new Error('No se pudo preparar el sticker.')
    }

    sticker.isAnimated = true
    sticker.mimetype = 'image/webp'
    sticker.audioMessage = audio

    if (quoted?.key?.id) {
        sticker.contextInfo = {
            stanzaId: quoted.key.id,
            participant: quoted.key.participant,
            remoteJid: chat
        }
    }

    const message = {
        __proto__: prepared,
        audioStickerMessage: {
            message: prepared
        },
        messageContextInfo: {
            messageSecret: crypto.randomBytes(32)
        }
    }

    await sock.relayMessage(
        chat,
        message,
        {
            messageId: crypto.randomBytes(10).toString('hex')
        }
    )
}

handler.run = async (sock, m, args = []) => {
    let input
    let output

    try {
        const citado = obtenerStickerCitado(m)

        if (!citado) {
            return sock.sendMessage(m.chat, {
                text: '🐸 Responde a un sticker con *.wm Nombre del paquete*.'
            }, { quoted: m })
        }

        let texto = args.join(' ').trim()

        if (!texto) {
            texto = m.pushName || 'PEPE BOT'
        }

        await sock.sendMessage(m.chat, {
            react: {
                text: citado.audio ? '🔥' : '❤️',
                key: m.key
            }
        })

        const buffer = await descargarSticker(citado.sticker)

        if (!buffer.length) {
            throw new Error('No se pudo descargar el sticker.')
        }

        const tmp = os.tmpdir()
        const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`

        input = path.join(tmp, `pepe_wm_in_${id}.webp`)
        output = path.join(tmp, `pepe_wm_out_${id}.webp`)

        fs.writeFileSync(input, buffer)

        const img = new webp.Image()
        await img.load(input)

        img.exif = crearExif(texto, id)

        await img.save(output)

        const resultado = fs.readFileSync(output)

        if (citado.audio) {
            await enviarStickerSonido(
                sock,
                m.chat,
                resultado,
                citado.audio,
                citado
            )
        } else {
            await enviarStickerNormal(
                sock,
                m.chat,
                resultado,
                m
            )
        }

        await sock.sendMessage(m.chat, {
            react: {
                text: '✅',
                key: m.key
            }
        })

    } catch (error) {
        console.error('Error en .wm:', error)

        await sock.sendMessage(m.chat, {
            text: '❌ No se pudo cambiar el nombre del sticker.'
        }, { quoted: m })

    } finally {
        for (const file of [input, output]) {
            if (file && fs.existsSync(file)) {
                try {
                    fs.unlinkSync(file)
                } catch {}
            }
        }
    }
}

handler.command = ['wm']
handler.help = ['wm']
handler.tags = ['stickers']
handler.menu = true

export default handler
