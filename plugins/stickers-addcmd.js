
import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import config from '../config.js'
import { downloadMediaMessage } from '@whiskeysockets/baileys'

const DB_DIR = './database'
const DB_FILE = path.join(DB_DIR, 'stickercmd.json')

if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true })
}

function leerDB() {
    try {
        if (!fs.existsSync(DB_FILE)) return {}
        const data = fs.readFileSync(DB_FILE, 'utf8')
        return data.trim() ? JSON.parse(data) : {}
    } catch {
        return {}
    }
}

function guardarDB(db) {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2))
}

function desenvolver(message) {
    let contenido = message

    for (let i = 0; contenido && i < 10; i++) {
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

async function obtenerHash(sock, mensaje, sticker) {
    // Identificador del contenido del sticker
    if (sticker.fileSha256) {
        return Buffer.from(sticker.fileSha256).toString('base64')
    }

    // Alternativa si WhatsApp no proporciona fileSha256
    const buffer = await descargar(sock, mensaje)

    return crypto
        .createHash('sha256')
        .update(buffer)
        .digest('base64')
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

    // Solo administradores pueden configurar o eliminar
    if (!await esAdmin(sock, m)) return

    const contextInfo = buscarContextInfo(m.message)

    if (!contextInfo?.quotedMessage) {
        return m.reply(
            '🐸 Responde directamente a un sticker.\n\n' +
            `Ejemplo: ${config.PREFIX}addcmd ${config.PREFIX}n ola`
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

    let hash

    try {
        hash = await obtenerHash(sock, mensajeCitado, sticker)
    } catch {
        return m.reply('❌ No pude identificar el sticker.')
    }

    const db = leerDB()

    if (!db[m.chat]) db[m.chat] = {}

    if (m.command === 'addcmd') {
        const texto = args.join(' ').trim()
        const prefix = config.PREFIX

        if (!texto.startsWith(prefix)) {
            return m.reply(
                `❌ Escribe el comando completo.\n\n` +
                `Ejemplo: ${prefix}addcmd ${prefix}n ola`
            )
        }

        const comando = texto.trim()

        if (comando.length <= prefix.length) {
            return m.reply('❌ Debes escribir un comando válido.')
        }

        db[m.chat][hash] = comando
        guardarDB(db)

        return m.reply(
            `🐸 *STICKER CONFIGURADO*\n\n` +
            `> ✅ Comando guardado:\n` +
            `> ${comando}\n\n` +
            `> 💚 Cualquier miembro podrá activar este comando enviando el sticker.`
        )
    }

    if (m.command === 'delcmd') {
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
            `> ✅ Se eliminó:\n` +
            `> ${eliminado}`
        )
    }
}

// Detectar stickers enviados por cualquier miembro
handler.all = async (sock, m) => {
    if (!m.isGroup || !m.message) return

    const sticker = desenvolver(m.message)
    if (!sticker) return

    try {
        const hash = await obtenerHash(
            sock,
            {
                key: m.key,
                message: m.message
            },
            sticker
        )

        const db = leerDB()
        const comando = db[m.chat]?.[hash]

        if (!comando) return

        // Ejecutar el comando completo con sus argumentos
        m.text = comando

    } catch (error) {
        console.error('[STICKER CMD]', error)
    }
}

handler.command = ['addcmd', 'delcmd']
handler.help = ['addcmd <comando>', 'delcmd']
handler.tags = ['stickers']
handler.menu = true

export default handler
