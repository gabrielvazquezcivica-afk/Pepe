
import fs from 'node:fs'
import path from 'node:path'

import {
    proto,
    downloadMediaMessage,
    prepareWAMessageMedia,
    generateWAMessageFromContent
} from '@whiskeysockets/baileys'

const DB_DIR = './database'
const DB_FILE = path.join(DB_DIR, 'ventas-textos.json')
const MAX_IMAGES = 10

const CATALOGOS = {
    setventas: 'ventas',
    ventas: 'ventas',
    delventas: 'ventas',
    setdiamantes: 'diamantes',
    diamantes: 'diamantes',
    deldiamantes: 'diamantes',
    setplataformas: 'plataformas',
    plataformas: 'plataformas',
    delplataformas: 'plataformas'
}

const COMANDOS = [
    'setventas',
    'ventas',
    'delventas',
    'setdiamantes',
    'diamantes',
    'deldiamantes',
    'setplataformas',
    'plataformas',
    'delplataformas',
    'addventa',
    'deladd',
    'delprincipal',
    'vendedores',
    'ventashelp'
]

const handler = {}

function crearDB() {
    if (!fs.existsSync(DB_DIR)) {
        fs.mkdirSync(DB_DIR, { recursive: true })
    }

    if (!fs.existsSync(DB_FILE)) {
        fs.writeFileSync(DB_FILE, '{}')
    }
}

function cargarDB() {
    crearDB()

    try {
        return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))
    } catch {
        return {}
    }
}

function guardarDB(db) {
    crearDB()
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2))
}

function crearCatalogo() {
    return {
        texto: '',
        imagenes: []
    }
}

function obtenerGrupo(db, chat) {
    if (!db[chat]) {
        db[chat] = {
            principal: null,
            vendedores: [],
            textos: {
                ventas: crearCatalogo(),
                diamantes: crearCatalogo(),
                plataformas: crearCatalogo()
            }
        }
    }

    const grupo = db[chat]

    if (!Array.isArray(grupo.vendedores)) {
        grupo.vendedores = []
    }

    if (!grupo.textos || typeof grupo.textos !== 'object') {
        grupo.textos = {}
    }

    for (const nombre of ['ventas', 'diamantes', 'plataformas']) {
        const apartado = grupo.textos[nombre]

        if (typeof apartado === 'string') {
            grupo.textos[nombre] = {
                texto: apartado,
                imagenes: []
            }
        } else if (!apartado || typeof apartado !== 'object') {
            grupo.textos[nombre] = crearCatalogo()
        }

        if (typeof grupo.textos[nombre].texto !== 'string') {
            grupo.textos[nombre].texto = ''
        }

        if (!Array.isArray(grupo.textos[nombre].imagenes)) {
            grupo.textos[nombre].imagenes = []
        }
    }

    return grupo
}

function normalizarJid(jid) {
    if (!jid) return ''

    return String(jid)
        .replace(/:\d+@/, '@')
        .trim()
        .toLowerCase()
}

function esMismoUsuario(a, b) {
    return normalizarJid(a) === normalizarJid(b)
}

function obtenerMensajeReal(m) {
    let mensaje = m?.message || {}

    while (mensaje) {
        if (mensaje.ephemeralMessage?.message) {
            mensaje = mensaje.ephemeralMessage.message
            continue
        }

        if (mensaje.viewOnceMessage?.message) {
            mensaje = mensaje.viewOnceMessage.message
            continue
        }

        if (mensaje.viewOnceMessageV2?.message) {
            mensaje = mensaje.viewOnceMessageV2.message
            continue
        }

        if (mensaje.documentWithCaptionMessage?.message) {
            mensaje = mensaje.documentWithCaptionMessage.message
            continue
        }

        break
    }

    return mensaje || {}
}

function obtenerTextoMensaje(m) {
    if (typeof m?.text === 'string' && m.text.trim()) {
        return m.text.trim()
    }

    if (typeof m?.body === 'string' && m.body.trim()) {
        return m.body.trim()
    }

    const mensaje = obtenerMensajeReal(m)

    return (
        mensaje.conversation ||
        mensaje.extendedTextMessage?.text ||
        mensaje.imageMessage?.caption ||
        mensaje.videoMessage?.caption ||
        mensaje.documentMessage?.caption ||
        mensaje.buttonsResponseMessage?.selectedButtonId ||
        mensaje.templateButtonReplyMessage?.selectedId ||
        ''
    ).trim()
}

function normalizarComando(texto) {
    return String(texto || '')
        .trim()
        .split(/\s+/)[0]
        .replace(/^[.!/#]+/, '')
        .toLowerCase()
}

function obtenerComando(m, args = []) {
    const candidatos = [
        m?.command,
        m?.cmd,
        obtenerTextoMensaje(m).split(/\s+/)[0],
        args[0]
    ]

    for (const candidato of candidatos) {
        const comando = normalizarComando(candidato)

        if (COMANDOS.includes(comando)) {
            return comando
        }
    }

    return ''
}

function obtenerContenido(m, args, comando) {
    const texto = obtenerTextoMensaje(m)

    if (texto) {
        const partes = texto.trim().split(/\s+/)
        const primero = normalizarComando(partes[0])

        if (primero === comando) {
            return partes.slice(1).join(' ').trim()
        }

        if (m?.command || m?.cmd) {
            return texto.trim()
        }
    }

    const argumentos = Array.isArray(args)
        ? [...args]
        : String(args || '').split(/\s+/)

    if (argumentos.length && normalizarComando(argumentos[0]) === comando) {
        argumentos.shift()
    }

    return argumentos.join(' ').trim()
}

function obtenerRemitente(m) {
    return (
        m?.sender ||
        m?.key?.participant ||
        m?.participant ||
        ''
    )
}

function obtenerChat(m) {
    return m?.chat || m?.key?.remoteJid || ''
}

async function reaccionar(sock, m, emoji) {
    const chat = obtenerChat(m)

    if (!chat || !m?.key) return

    try {
        await sock.sendMessage(chat, {
            react: {
                text: emoji,
                key: m.key
            }
        })
    } catch {}
}

async function responder(sock, m, texto) {
    const chat = obtenerChat(m)

    if (!chat) return

    return sock.sendMessage(
        chat,
        { text: texto },
        { quoted: m }
    )
}

async function esAdmin(sock, chat, usuario) {
    try {
        const metadata = await sock.groupMetadata(chat)

        const participante = metadata.participants.find(p => {
            return [
                p.id,
                p.jid,
                p.lid
            ].some(jid => esMismoUsuario(jid, usuario))
        })

        return Boolean(
            participante?.admin === 'admin' ||
            participante?.admin === 'superadmin'
        )
    } catch {
        return false
    }
}

function esVendedor(grupo, usuario) {
    if (!usuario) return false

    if (grupo.principal && esMismoUsuario(grupo.principal, usuario)) {
        return true
    }

    return grupo.vendedores.some(v => esMismoUsuario(v, usuario))
}

function obtenerContextInfo(m) {
    const mensaje = obtenerMensajeReal(m)

    return (
        mensaje.extendedTextMessage?.contextInfo ||
        mensaje.imageMessage?.contextInfo ||
        mensaje.videoMessage?.contextInfo ||
        mensaje.documentMessage?.contextInfo ||
        {}
    )
}

function obtenerMencion(m, args = []) {
    const contextInfo = obtenerContextInfo(m)

    const menciones = [
        ...(m?.mentionedJid || []),
        ...(contextInfo.mentionedJid || [])
    ]

    if (menciones.length) {
        return menciones[0]
    }

    if (m?.quoted?.sender) {
        return m.quoted.sender
    }

    if (m?.quoted?.participant) {
        return m.quoted.participant
    }

    if (contextInfo.participant && contextInfo.quotedMessage) {
        return contextInfo.participant
    }

    for (const arg of args) {
        const posible = String(arg).replace(/[^\d@a-z._-]/gi, '')

        if (posible.includes('@')) {
            return posible
        }
    }

    return ''
}

async function obtenerImagen(m, sock) {
    const mensaje = obtenerMensajeReal(m)

    if (mensaje.imageMessage) {
        try {
            return await downloadMediaMessage(
                m,
                'buffer',
                {},
                {
                    reuploadRequest: sock.updateMediaMessage
                }
            )
        } catch {
            return null
        }
    }

    if (m?.quoted?.download && typeof m.quoted.download === 'function') {
        try {
            return await m.quoted.download()
        } catch {}
    }

    const contextInfo = obtenerContextInfo(m)

    if (contextInfo.quotedMessage?.imageMessage) {
        const mensajeCitado = {
            key: {
                remoteJid: obtenerChat(m),
                id: contextInfo.stanzaId,
                participant: contextInfo.participant,
                fromMe: false
            },
            message: contextInfo.quotedMessage
        }

        try {
            return await downloadMediaMessage(
                mensajeCitado,
                'buffer',
                {},
                {
                    reuploadRequest: sock.updateMediaMessage
                }
            )
        } catch {}
    }

    return null
}

function obtenerImagenesValidas(imagenes = []) {
    return imagenes
        .map(imagen => {
            if (typeof imagen === 'string') {
                return {
                    data: imagen,
                    mimetype: 'image/jpeg'
                }
            }

            return imagen
        })
        .filter(imagen => imagen?.data)
        .slice(0, MAX_IMAGES)
}

async function mostrarApartado(sock, m, nombre, apartado) {
    const chat = obtenerChat(m)
    const texto = apartado.texto?.trim() || ''
    const imagenes = obtenerImagenesValidas(apartado.imagenes)

    if (!texto && !imagenes.length) {
        await responder(
            sock,
            m,
            `> 🐸 No hay información guardada en el apartado de *${nombre}*.`
        )
        return
    }

    if (!imagenes.length) {
        await sock.sendMessage(
            chat,
            { text: texto },
            { quoted: m }
        )
        return
    }

    if (imagenes.length === 1) {
        const imagen = imagenes[0]

        await sock.sendMessage(
            chat,
            {
                image: Buffer.from(imagen.data, 'base64'),
                caption: texto || `🐸 ${nombre.toUpperCase()}`
            },
            { quoted: m }
        )

        return
    }

    const cards = []

    for (let i = 0; i < imagenes.length; i++) {
        const imagen = imagenes[i]
        const buffer = Buffer.from(imagen.data, 'base64')

        const media = await prepareWAMessageMedia(
            { image: buffer },
            { upload: sock.waUploadToServer }
        )

        cards.push({
            header: proto.Message.InteractiveMessage.Header.create({
                title: `Imagen ${i + 1}`,
                hasMediaAttachment: true,
                imageMessage: media.imageMessage
            }),

            body: proto.Message.InteractiveMessage.Body.create({
                text: `🐸 Imagen ${i + 1} de ${imagenes.length}`
            }),

            nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
                buttons: []
            })
        })
    }

    const interactiveMessage = proto.Message.InteractiveMessage.create({
        body: proto.Message.InteractiveMessage.Body.create({
            text: texto || `🐸 Catálogo de ${nombre}`
        }),

        footer: proto.Message.InteractiveMessage.Footer.create({
            text: '🐸 PEPE BOT'
        }),

        header: proto.Message.InteractiveMessage.Header.create({
            title: nombre.toUpperCase(),
            hasMediaAttachment: false
        }),

        carouselMessage: proto.Message.InteractiveMessage.CarouselMessage.create({
            cards
        })
    })

    const mensaje = generateWAMessageFromContent(
        chat,
        {
            viewOnceMessage: {
                message: {
                    interactiveMessage
                }
            }
        },
        {
            userJid: sock.user.id,
            quoted: m
        }
    )

    await sock.relayMessage(
        chat,
        mensaje.message,
        { messageId: mensaje.key.id }
    )
}

async function guardarCatalogo(sock, m, grupo, nombre, contenido, imagen) {
    const apartado = grupo.textos[nombre]

    if (contenido) {
        apartado.texto = contenido
    }

    if (imagen) {
        if (apartado.imagenes.length >= MAX_IMAGES) {
            await responder(
                sock,
                m,
                `> ⚠️ Este catálogo ya tiene el máximo de ${MAX_IMAGES} imágenes.`
            )
            return false
        }

        apartado.imagenes.push({
            data: imagen.toString('base64'),
            mimetype: 'image/jpeg'
        })
    }

    return true
}

handler.run = async (sock, m, args = []) => {
    const chat = obtenerChat(m)
    const usuario = obtenerRemitente(m)

    if (!chat || !chat.endsWith('@g.us')) return

    const comando = obtenerComando(m, args)

    if (!comando) return

    const db = cargarDB()
    const grupo = obtenerGrupo(db, chat)
    const nombre = CATALOGOS[comando]

    if (['ventas', 'diamantes', 'plataformas'].includes(comando)) {
        await reaccionar(sock, m, '🔎')

        await mostrarApartado(
            sock,
            m,
            nombre,
            grupo.textos[nombre]
        )

        return
    }

    if (['setventas', 'setdiamantes', 'setplataformas'].includes(comando)) {
        const contenido = obtenerContenido(m, args, comando)
        const autorizado = esVendedor(grupo, usuario)

        if (!grupo.principal && !autorizado) {
            const admin = await esAdmin(sock, chat, usuario)

            if (!admin) {
                await reaccionar(sock, m, '❌')
                return
            }
        }

        if (grupo.principal && !autorizado) {
            await reaccionar(sock, m, '❌')
            return
        }

        const imagen = await obtenerImagen(m, sock)

        if (!contenido && !imagen) {
            await responder(
                sock,
                m,
                '> ⚠️ Escribe el texto que deseas guardar o responde a una imagen con este comando.'
            )
            return
        }

        if (!grupo.principal) {
            grupo.principal = usuario
        }

        const guardado = await guardarCatalogo(
            sock,
            m,
            grupo,
            nombre,
            contenido,
            imagen
        )

        if (!guardado) return

        guardarDB(db)

        await reaccionar(sock, m, '✅')

        await responder(
            sock,
            m,
            `> ✅ Se actualizó correctamente el apartado de *${nombre}*.\n\n` +
            `> 👑 Vendedor principal: @${grupo.principal.split('@')[0]}`
        )

        return
    }

    if (['delventas', 'deldiamantes', 'delplataformas'].includes(comando)) {
        if (!esVendedor(grupo, usuario)) {
            await reaccionar(sock, m, '❌')
            return
        }

        const apartado = grupo.textos[nombre]

        apartado.texto = ''
        apartado.imagenes = []

        guardarDB(db)

        await reaccionar(sock, m, '🗑️')

        await responder(
            sock,
            m,
            `> 🗑️ Se eliminó toda la información del apartado de *${nombre}*.`
        )

        return
    }

    if (comando === 'delprincipal') {
        if (
            !grupo.principal ||
            !esMismoUsuario(grupo.principal, usuario)
        ) {
            await reaccionar(sock, m, '❌')
            return
        }

        delete db[chat]

        guardarDB(db)

        await reaccionar(sock, m, '🗑️')

        await responder(
            sock,
            m,
            `> 🗑️ *VENDEDOR PRINCIPAL ELIMINADO*\n\n` +
            `> Se eliminó toda la información de este grupo:\n\n` +
            `> 👑 Vendedor principal\n` +
            `> 🛍️ Vendedores autorizados\n` +
            `> 📦 Catálogo de ventas\n` +
            `> 💎 Catálogo de diamantes\n` +
            `> 🎮 Catálogo de plataformas\n` +
            `> 🖼️ Todas las imágenes guardadas\n\n` +
            `> 🐸 El grupo quedó sin vendedor principal. Un administrador podrá configurarlo nuevamente.`
        )

        return
    }

    if (comando === 'addventa' || comando === 'deladd') {
        if (!grupo.principal || !esMismoUsuario(grupo.principal, usuario)) {
            await reaccionar(sock, m, '❌')
            return
        }

        const objetivo = obtenerMencion(m, args)

        if (!objetivo) {
            await responder(
                sock,
                m,
                `> ⚠️ Menciona a una persona o responde a su mensaje.\n\n` +
                `> Ejemplo: .${comando} @usuario`
            )
            return
        }

        if (esMismoUsuario(objetivo, grupo.principal)) {
            await responder(
                sock,
                m,
                '> ⚠️ El vendedor principal no puede eliminarse de la lista.'
            )
            return
        }

        const indice = grupo.vendedores.findIndex(v => esMismoUsuario(v, objetivo))

        if (comando === 'addventa') {
            if (indice !== -1) {
                await responder(
                    sock,
                    m,
                    '> ⚠️ Esa persona ya está autorizada como vendedor.'
                )
                return
            }

            grupo.vendedores.push(objetivo)

            guardarDB(db)

            await reaccionar(sock, m, '✅')

            await responder(
                sock,
                m,
                `> ✅ @${objetivo.split('@')[0]} ahora es vendedor autorizado.\n\n` +
                `> 🛍️ Puede editar y eliminar los tres catálogos.`
            )

            return
        }

        if (indice === -1) {
            await responder(
                sock,
                m,
                '> ⚠️ Esa persona no está en la lista de vendedores.'
            )
            return
        }

        grupo.vendedores.splice(indice, 1)

        guardarDB(db)

        await reaccionar(sock, m, '🗑️')

        await responder(
            sock,
            m,
            `> 🗑️ Se retiraron los permisos de vendedor de @${objetivo.split('@')[0]}.`
        )

        return
    }

    if (comando === 'vendedores') {
        const lista = [
            grupo.principal
                ? `👑 Principal: @${grupo.principal.split('@')[0]}`
                : '👑 Principal: Sin configurar',

            ...grupo.vendedores.map(
                v => `🛍️ Vendedor: @${v.split('@')[0]}`
            )
        ]

        await sock.sendMessage(chat, {
            text: `🐸 *VENDEDORES DE PEPE BOT*\n\n${lista.join('\n')}`,
            mentions: [
                ...(grupo.principal ? [grupo.principal] : []),
                ...grupo.vendedores
            ]
        }, { quoted: m })

        return
    }

    if (comando === 'ventashelp') {
        await responder(
            sock,
            m,
            `🐸 *PEPE BOT - AYUDA DE CATÁLOGOS*\n\n` +
            `📦 *Consultar catálogos*\n` +
            `> .ventas\n` +
            `> .diamantes\n` +
            `> .plataformas\n\n` +
            `✏️ *Editar catálogos*\n` +
            `> .setventas texto\n` +
            `> .setdiamantes texto\n` +
            `> .setplataformas texto\n\n` +
            `🖼️ *Agregar imágenes*\n` +
            `> Responde a una imagen con .setventas\n` +
            `> Responde a una imagen con .setdiamantes\n` +
            `> Responde a una imagen con .setplataformas\n\n` +
            `🗑️ *Eliminar catálogos*\n` +
            `> .delventas\n` +
            `> .deldiamantes\n` +
            `> .delplataformas\n\n` +
            `👥 *Administrar vendedores*\n` +
            `> .addventa @usuario\n` +
            `> .deladd @usuario\n` +
            `> .vendedores\n` +
            `> .delprincipal`
)
    }
}

handler.command = [
    'setventas',
    'ventas',
    'delventas',
    'setdiamantes',
    'diamantes',
    'deldiamantes',
    'setplataformas',
    'plataformas',
    'delplataformas',
    'addventa',
    'deladd',
    'delprincipal',
    'vendedores',
    'ventashelp'
]

handler.help = [
    'ventas',
    'diamantes',
    'plataformas',
    'setventas',
    'setdiamantes',
    'setplataformas',
    'addventa',
    'deladd',
    'delprincipal',
    'vendedores',
    'ventashelp'
]

handler.tags = ['ventas']
handler.menu = true

export default handler
