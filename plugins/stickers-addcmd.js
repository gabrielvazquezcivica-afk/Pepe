
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import config from '../config.js'
import {
    downloadMediaMessage
} from '@whiskeysockets/baileys'

const DB_DIR = './database'
const DB_FILE = path.join(DB_DIR, 'stickercmd.json')

if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true })
}

function leerDB() {
    try {
        if (!fs.existsSync(DB_FILE)) return {}

        const contenido = fs.readFileSync(DB_FILE, 'utf8')
        return contenido.trim() ? JSON.parse(contenido) : {}
    } catch {
        return {}
    }
}

function guardarDB(db) {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2))
}

function desenvolver(message) {
    let contenido = message

    while (contenido) {
        if (contenido.stickerMessage) {
            return contenido.stickerMessage
        }

        contenido =
            contenido.ephemeralMessage?.message ||
            contenido.viewOnceMessage?.message ||
            contenido.viewOnceMessageV2?.message ||
            contenido.documentWithCaptionMessage?.message
    }

    return null
}

function buscarContextInfo(objeto, profundidad = 0) {
    if (!objeto || typeof objeto !== 'object' || profundidad > 10) {
        return null
    }

    if (objeto.contextInfo?.quotedMessage) {
        return objeto.contextInfo
    }

    for (const valor of Object.values(objeto)) {
        if (valor && typeof valor === 'object') {
            const resultado = buscarContextInfo(valor, profundidad + 1)
            if (resultado) return resultado
        }
    }

    return null
}

function obtenerHash(buffer) {
    return crypto
        .createHash('sha256')
        .update(buffer)
        .digest('hex')
}

async function descargar(sock, mensaje) {
    const buffer = await downloadMediaMessage(
        mensaje,
        'buffer',
        {},
        {
            logger: console,
            reuploadRequest: sock.updateMediaMessage
        }
    )

    return Buffer.from(buffer)
}

function limpiarJid(jid) {
    return String(jid || '').split(':')[0]
}

async function esAdmin(sock, m) {
    if (!m.isGroup) return false

    try {
        const metadata = await sock.groupMetadata(m.chat)

        const idsUsuario = [
            m.sender,
            m.senderLid,
            m.key?.participant,
            m.key?.participantAlt
        ]
            .filter(Boolean)
            .map(limpiarJid)

        const participante = metadata.participants.find(p => {
            const ids = [
                p.id,
                p.jid,
                p.lid,
                p.phoneNumber
            ]
                .filter(Boolean)
                .map(limpiarJid)

            return ids.some(id => idsUsuario.includes(id))
        })

        return ['admin', 'superadmin'].includes(participante?.admin)
    } catch {
        return false
    }
}

const handler = {}

handler.run = async (sock, m, args = []) => {
    if (!m.isGroup) return

    // Solo administradores pueden agregar o quitar stickers
    if (!await esAdmin(sock, m)) return

    const comando = m.command
    const contextInfo = buscarContextInfo(m.message)

    if (!contextInfo?.quotedMessage) {
        return m.reply(
            '🐸 Responde directamente a un sticker.\n\n' +
            `Ejemplo: ${config.PREFIX}addcmd ${config.PREFIX}kick`
        )
    }

    const quotedMessage = contextInfo.quotedMessage
    const sticker = desenvolver(quotedMessage)

    if (!sticker) {
        return m.reply('❌ El mensaje citado no es un sticker.')
    }

    const mensajeCitado = {
        key: {
            remoteJid: m.chat,
            id: contextInfo.stanzaId,
            participant: contextInfo.participant || m.sender
        },
        message: quotedMessage
    }

    let buffer

    try {
        buffer = await descargar(sock, mensajeCitado)
    } catch {
        return m.reply('❌ No pude descargar el sticker citado.')
    }

    const hash = obtenerHash(buffer)
    const db = leerDB()

    if (!db[m.chat]) db[m.chat] = {}

    if (comando === 'addcmd') {
        const texto = args.join(' ').trim()
        const prefix = config.PREFIX

        if (!texto.startsWith(prefix)) {
            return m.reply(
                `❌ Escribe un comando válido.\n\n` +
                `Ejemplo: ${prefix}addcmd ${prefix}kick`
            )
        }

        const comandoGuardado = texto.slice(prefix.length).trim()

        if (!comandoGuardado) {
            return m.reply('❌ Debes escribir el comando que tendrá el sticker.')
        }

        db[m.chat][hash] = comandoGuardado
        guardarDB(db)

        return m.reply(
            `🐸 *STICKER CONFIGURADO*\n\n` +
            `> ✅ El sticker ahora ejecutará:\n` +
            `> ${prefix}${comandoGuardado}\n\n` +
            `> 💚 Configuración guardada para este grupo.`
        )
    }

    if (comando === 'delcmd') {
        if (!db[m.chat]?.[hash]) {
            return m.reply('❌ Este sticker no tiene ningún comando configurado.')
        }

        const eliminado = db[m.chat][hash]

        delete db[m.chat][hash]

        if (!Object.keys(db[m.chat]).length) {
            delete db[m.chat]
        }

        guardarDB(db)

        return m.reply(
            `🐸 *COMANDO ELIMINADO*\n\n` +
            `> ✅ Se eliminó el comando:\n` +
            `> ${config.PREFIX}${eliminado}`
        )
    }
}

// Cualquier miembro puede activar un sticker configurado
handler.all = async (sock, m) => {
    if (!m.isGroup || !m.message || m.text) return

    const sticker = desenvolver(m.message)
    if (!sticker) return

    try {
        const buffer = await descargar(sock, {
            key: m.key,
            message: m.message
        })

        const hash = obtenerHash(buffer)
        const db = leerDB()
        const comando = db[m.chat]?.[hash]

        if (!comando) return

        // Convertir el sticker en un comando normal
        m.text = `${config.PREFIX}${comando}`

    } catch (error) {
        console.error('[STICKER CMD]', error)
    }
}

handler.command = ['addcmd', 'delcmd']
handler.help = ['addcmd <comando>', 'delcmd']
handler.tags = ['stickers']
handler.menu = true

export default handler
