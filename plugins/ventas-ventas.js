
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

const handler = {}

// Crear apartado
function crearApartado() {
    return {
        texto: '',
        imagenes: []
    }
}

// Crear grupo
function crearGrupo() {
    return {
        principal: null,
        vendedores: [],
        textos: {
            ventas: crearApartado(),
            diamantes: crearApartado(),
            plataformas: crearApartado()
        }
    }
}

// Cargar base de datos
function cargarDB() {
    if (!fs.existsSync(DB_DIR)) {
        fs.mkdirSync(DB_DIR, { recursive: true })
    }

    if (!fs.existsSync(DB_FILE)) {
        fs.writeFileSync(DB_FILE, '{}')
    }

    try {
        return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))
    } catch {
        return {}
    }
}

// Guardar base de datos
function guardarDB(db) {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2))
}

// Obtener grupo
function obtenerGrupo(db, chat) {
    if (!db[chat]) db[chat] = crearGrupo()

    const grupo = db[chat]

    grupo.textos ||= {}

    for (const tipo of ['ventas', 'diamantes', 'plataformas']) {
        const actual = grupo.textos[tipo]

        if (typeof actual === 'string') {
            grupo.textos[tipo] = {
                texto: actual,
                imagenes: []
            }
        } else if (!actual || typeof actual !== 'object') {
            grupo.textos[tipo] = crearApartado()
        } else {
            grupo.textos[tipo].texto ||= ''
            grupo.textos[tipo].imagenes ||= []
        }
    }

    grupo.vendedores ||= []
    grupo.principal ||= null

    return grupo
}

// Obtener mensaje real
function obtenerMensajeReal(message) {
    let msg = message

    while (msg) {
        if (msg.ephemeralMessage?.message) {
            msg = msg.ephemeralMessage.message
            continue
        }

        if (msg.viewOnceMessage?.message) {
            msg = msg.viewOnceMessage.message
            continue
        }

        if (msg.viewOnceMessageV2?.message) {
            msg = msg.viewOnceMessageV2.message
            continue
        }

        if (msg.viewOnceMessageV2Extension?.message) {
            msg = msg.viewOnceMessageV2Extension.message
            continue
        }

        break
    }

    return msg || {}
}

// Obtener texto
function obtenerTextoMensaje(m) {
    const msg = obtenerMensajeReal(m.message)

    return (
        m.text ||
        m.body ||
        msg.conversation ||
        msg.extendedTextMessage?.text ||
        msg.imageMessage?.caption ||
        msg.videoMessage?.caption ||
        ''
    ).trim()
}

// Obtener comando
function obtenerComando(m, args = []) {
    const texto = obtenerTextoMensaje(m)

    const primerTexto = texto.split(/\s+/)[0] || ''
    const primerArg = String(args[0] || '')

    return String(
        m.command ||
        m.cmd ||
        primerTexto ||
        primerArg
    )
        .replace(/^[.!/#]/, '')
        .toLowerCase()
}

// Obtener contenido
function obtenerContenido(m, args = []) {
    const texto = obtenerTextoMensaje(m)

    if (texto) {
        return texto
            .replace(/^[.!/#]/, '')
            .replace(/^\S+\s*/, '')
            .trim()
    }

    if (args.length) {
        return args.join(' ').trim()
    }

    return ''
}

// Obtener imagen actual
function obtenerImagenActual(m) {
    const msg = obtenerMensajeReal(m.message)
    return msg.imageMessage || null
}

// Obtener imagen citada
function obtenerImagenCitada(m) {
    const msg = obtenerMensajeReal(m.message)

    const context =
        msg.extendedTextMessage?.contextInfo ||
        msg.imageMessage?.contextInfo ||
        msg.videoMessage?.contextInfo

    if (!context?.quotedMessage) return null

    const quoted = obtenerMensajeReal(context.quotedMessage)

    if (!quoted.imageMessage) return null

    return {
        key: {
            remoteJid: m.chat || m.key?.remoteJid,
            id: context.stanzaId,
            participant: context.participant
        },
        message: context.quotedMessage
    }
}

// Descargar imagen
async function descargarImagen(sock, m) {
    let mensaje = null

    if (obtenerImagenActual(m)) {
        mensaje = m
    } else {
        mensaje = obtenerImagenCitada(m)
    }

    if (!mensaje) return null

    try {
        const buffer = await downloadMediaMessage(
            mensaje,
            'buffer',
            {},
            {
                logger: sock.logger,
                reuploadRequest: sock.updateMediaMessage
            }
        )

        if (!buffer?.length) return null

        const real = obtenerMensajeReal(mensaje.message)

        return {
            data: Buffer.from(buffer).toString('base64'),
            mimetype: real.imageMessage?.mimetype || 'image/jpeg'
        }
    } catch (error) {
        console.error('[PEPE VENTAS] Error descargando imagen:', error.message)
        return null
    }
}

// Reaccionar
async function reaccion(sock, m, emoji) {
    return sock.sendMessage(
        m.chat || m.key?.remoteJid,
        {
            react: {
                text: emoji,
                key: m.key
            }
        }
    ).catch(() => {})
}

// Responder
async function responder(sock, m, texto) {
    return sock.sendMessage(
        m.chat || m.key?.remoteJid,
        { text: texto },
        { quoted: m }
    )
}

// Normalizar JID
function normalizarJid(jid = '') {
    return jid.replace(/:\d+@/, '@')
}

// Comparar usuarios
function mismoUsuario(a, b) {
    return normalizarJid(a) === normalizarJid(b)
}

// Comprobar administrador
async function esAdmin(sock, chat, usuario) {
    try {
        const metadata = await sock.groupMetadata(chat)

        const participante = metadata.participants.find(p =>
            mismoUsuario(p.id, usuario)
        )

        return (
            participante?.admin === 'admin' ||
            participante?.admin === 'superadmin'
        )
    } catch {
        return false
    }
}

// Obtener remitente
function obtenerUsuario(m) {
    return (
        m.sender ||
        m.key?.participant ||
        m.participant ||
        ''
    )
}

// Obtener usuario mencionado o citado
function obtenerObjetivo(m) {
    const msg = obtenerMensajeReal(m.message)

    const context =
        msg.extendedTextMessage?.contextInfo ||
        msg.imageMessage?.contextInfo

    const mencionado =
        m.mentionedJid?.[0] ||
        context?.mentionedJid?.[0]

    if (mencionado) return mencionado
    if (context?.participant) return context.participant
    if (m.quoted?.sender) return m.quoted.sender

    return null
}

// Comprobar vendedor
function esVendedor(grupo, usuario) {
    if (!usuario) return false

    if (grupo.principal && mismoUsuario(grupo.principal, usuario)) {
        return true
    }

    return grupo.vendedores.some(v => mismoUsuario(v, usuario))
}

// Comprobar vendedor principal
function esPrincipal(grupo, usuario) {
    return Boolean(
        grupo.principal &&
        mismoUsuario(grupo.principal, usuario)
    )
}

// Mostrar catálogo
async function mostrarApartado(sock, m, apartado, titulo) {
    const chat = m.chat || m.key?.remoteJid
    const imagenes = apartado.imagenes || []
    const texto = apartado.texto || ''

    if (!texto && !imagenes.length) {
        return responder(
            sock,
            m,
            `> ⚠️ Todavía no hay información guardada en ${titulo}.`
        )
    }

    if (!imagenes.length) {
        return sock.sendMessage(
            chat,
            { text: texto },
            { quoted: m }
        )
    }

    if (imagenes.length === 1) {
        return sock.sendMessage(
            chat,
            {
                image: Buffer.from(imagenes[0].data, 'base64'),
                mimetype: imagenes[0].mimetype || 'image/jpeg',
                caption: texto || `🐸 PEPE BOT — ${titulo} 💚`
            },
            { quoted: m }
        )
    }

    const Interactive = proto.Message.InteractiveMessage
    const Carousel = Interactive?.CarouselMessage

    if (
        typeof Interactive?.fromObject !== 'function' ||
        typeof Carousel?.fromObject !== 'function'
    ) {
        throw new Error('Tu instalación de Baileys no tiene disponible el esquema de carrusel.')
    }

    const cards = []

    for (let i = 0; i < imagenes.length; i++) {
        try {
            const buffer = Buffer.from(imagenes[i].data, 'base64')

            const media = await prepareWAMessageMedia(
                { image: buffer },
                {
                    upload: sock.waUploadToServer
                }
            )

            if (!media?.imageMessage) continue

            const card = Interactive.fromObject({
                header: {
                    title: '🐸 PEPE BOT',
                    hasMediaAttachment: true,
                    ...media
                },
                body: {
                    text:
                        `💚 ${titulo}\n\n` +
                        `🖼️ Imagen: ${i + 1}/${imagenes.length}`
                },
                footer: {
                    text: '🐸 PEPE BOT'
                },
                nativeFlowMessage: {
                    buttons: [],
                    messageVersion: 1
                }
            })

            cards.push(card)
        } catch (error) {
            console.error(`[PEPE VENTAS] Error preparando imagen ${i + 1}:`, error.message)
        }
    }

    if (!cards.length) {
        throw new Error('No se pudieron preparar las imágenes.')
    }

    const carouselMessage = Carousel.fromObject({
        cards,
        messageVersion: 1
    })

    const interactiveMessage = Interactive.fromObject({
        body: {
            text:
                `🐸 *PEPE BOT — ${titulo.toUpperCase()}* 💚\n\n` +
                `${texto || 'Aquí tienes nuestro catálogo.'}\n\n` +
                `🖼️ Imágenes: ${cards.length}\n` +
                'Desliza para ver todas las imágenes. ✨'
        },
        footer: {
            text: '💚 PEPE BOT'
        },
        header: {
            title: titulo,
            hasMediaAttachment: false
        },
        carouselMessage
    })

    const message = generateWAMessageFromContent(
        chat,
        {
            viewOnceMessage: {
                message: {
                    messageContextInfo: {
                        deviceListMetadata: {},
                        deviceListMetadataVersion: 2
                    },
                    interactiveMessage
                }
            }
        },
        {
            userJid: sock.user.id,
            quoted: m
        }
    )

    if (!message?.message || !message?.key?.id) {
        throw new Error('No se pudo generar el carrusel.')
    }

    return sock.relayMessage(
        chat,
        message.message,
        {
            messageId: message.key.id
        }
    )
}

// Guardar catálogo
async function guardarApartado(sock, m, grupo, tipo, titulo, args, db) {
    const contenido = obtenerContenido(m, args)
    const imagen = await descargarImagen(sock, m)
    const apartado = grupo.textos[tipo]

    if (contenido) {
        apartado.texto = contenido
    }

    if (imagen) {
        if (apartado.imagenes.length >= MAX_IMAGES) {
            return responder(
                sock,
                m,
                `> ⚠️ El catálogo ya tiene el máximo de ${MAX_IMAGES} imágenes.`
            )
        }

        apartado.imagenes.push(imagen)
    }

    if (!contenido && !imagen) {
        return responder(
            sock,
            m,
            '> ⚠️ Escribe el texto o envía/responde a una imagen para guardarla.'
        )
    }

    guardarDB(db)

    await reaccion(sock, m, '✅')

    return responder(
        sock,
        m,
        `> ✅ *${titulo} actualizado correctamente.*\n` +
        `> 📝 Texto: ${apartado.texto ? 'Guardado' : 'Sin texto'}\n` +
        `> 🖼️ Imágenes: ${apartado.imagenes.length}/${MAX_IMAGES}`
    )
}

// Ejecutar comandos
handler.run = async (sock, m, args = []) => {
    const chat = m.chat || m.key?.remoteJid
    const usuario = obtenerUsuario(m)

    if (!chat || !chat.endsWith('@g.us')) return

    const comando = obtenerComando(m, args)

    const comandosPermitidos = [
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
        'vendedores',
        'ventashelp'
    ]

    if (!comandosPermitidos.includes(comando)) return

    const db = cargarDB()
    const grupo = obtenerGrupo(db, chat)

    // Ayuda
    if (comando === 'ventashelp') {
        return responder(
            sock,
            m,
            '🐸 *PEPE BOT — VENTAS* 💚\n\n' +
            '📌 *CATÁLOGOS*\n' +
            '• .setventas texto\n' +
            '• .ventas\n' +
            '• .delventas\n\n' +
            '💎 *DIAMANTES*\n' +
            '• .setdiamantes texto\n' +
            '• .diamantes\n' +
            '• .deldiamantes\n\n' +
            '📱 *PLATAFORMAS*\n' +
            '• .setplataformas texto\n' +
            '• .plataformas\n' +
            '• .delplataformas\n\n' +
            '👥 *VENDEDORES*\n' +
            '• .addventa @usuario\n' +
            '• .deladd @usuario\n' +
            '• .vendedores\n\n' +
            '🖼️ Envía imágenes con el comando o responde a una imagen para agregarlas.'
        )
    }

    // Consultar catálogos
    const mostrar = {
        ventas: 'ventas',
        diamantes: 'diamantes',
        plataformas: 'plataformas'
    }

    if (mostrar[comando]) {
        await reaccion(sock, m, '🔎')

        try {
            await mostrarApartado(
                sock,
                m,
                grupo.textos[mostrar[comando]],
                comando
            )

            await reaccion(sock, m, '✅')
        } catch (error) {
            console.error('[PEPE VENTAS]', error)
            await reaccion(sock, m, '❌')
        }

        return
    }

    // Configurar catálogos
    const configuraciones = {
        setventas: ['ventas', 'VENTAS'],
        setdiamantes: ['diamantes', 'DIAMANTES'],
        setplataformas: ['plataformas', 'PLATAFORMAS']
    }

    if (configuraciones[comando]) {
        const [tipo, titulo] = configuraciones[comando]

        const autorizado = esVendedor(grupo, usuario)
        const admin = await esAdmin(sock, chat, usuario)

        if (!autorizado && !admin) {
            await reaccion(sock, m, '❌')
            return
        }

        // Registrar primer vendedor principal
        if (!grupo.principal) {
            if (!admin) {
                await reaccion(sock, m, '❌')
                return
            }

            grupo.principal = usuario
            guardarDB(db)
        }

        await reaccion(sock, m, '🔎')

        try {
            return await guardarApartado(
                sock,
                m,
                grupo,
                tipo,
                titulo,
                args,
                db
            )
        } catch (error) {
            console.error('[PEPE VENTAS]', error)
            await reaccion(sock, m, '❌')
            return
        }
    }

    // Eliminar catálogos
    const eliminaciones = {
        delventas: ['ventas', 'VENTAS'],
        deldiamantes: ['diamantes', 'DIAMANTES'],
        delplataformas: ['plataformas', 'PLATAFORMAS']
    }

    if (eliminaciones[comando]) {
        if (!esVendedor(grupo, usuario)) {
            await reaccion(sock, m, '❌')
            return
        }

        const [tipo, titulo] = eliminaciones[comando]

        grupo.textos[tipo] = crearApartado()
        guardarDB(db)

        await reaccion(sock, m, '🗑️')

        return responder(
            sock,
            m,
            `> ✅ Se eliminó el texto y las imágenes de ${titulo}.`
        )
    }

    // Agregar vendedor
    if (comando === 'addventa') {
        if (!esPrincipal(grupo, usuario)) {
            await reaccion(sock, m, '❌')
            return
        }

        const objetivo = obtenerObjetivo(m)

        if (!objetivo) {
            return responder(sock, m, '> ⚠️ Menciona o responde al usuario que deseas agregar.')
        }

        if (mismoUsuario(objetivo, grupo.principal)) {
            return responder(sock, m, '> ⚠️ Ese usuario ya es el vendedor principal.')
        }

        if (grupo.vendedores.some(v => mismoUsuario(v, objetivo))) {
            return responder(sock, m, '> ⚠️ Ese usuario ya es vendedor.')
        }

        grupo.vendedores.push(objetivo)
        guardarDB(db)

        await reaccion(sock, m, '✅')

        return responder(sock, m, '> ✅ Vendedor agregado correctamente.')
    }

    // Eliminar vendedor
    if (comando === 'deladd') {
        if (!esPrincipal(grupo, usuario)) {
            await reaccion(sock, m, '❌')
            return
        }

        const objetivo = obtenerObjetivo(m)

        if (!objetivo) {
            return responder(sock, m, '> ⚠️ Menciona o responde al vendedor que deseas eliminar.')
        }

        if (mismoUsuario(objetivo, grupo.principal)) {
            return responder(sock, m, '> ⚠️ No puedes eliminar al vendedor principal.')
        }

        const anterior = grupo.vendedores.length

        grupo.vendedores = grupo.vendedores.filter(
            v => !mismoUsuario(v, objetivo)
        )

        if (anterior === grupo.vendedores.length) {
            return responder(sock, m, '> ⚠️ Ese usuario no está registrado como vendedor.')
        }

        guardarDB(db)

        await reaccion(sock, m, '✅')

        return responder(sock, m, '> ✅ Vendedor eliminado correctamente.')
    }

    // Mostrar vendedores
    if (comando === 'vendedores') {
        if (!grupo.principal) {
            return responder(sock, m, '> ⚠️ Todavía no hay un vendedor principal configurado.')
        }

        const lista = [
            `👑 Principal: ${grupo.principal}`,
            '',
            '👥 Vendedores adicionales:',
            grupo.vendedores.length
                ? grupo.vendedores.map((v, i) => `${i + 1}. ${v}`).join('\n')
                : 'Ninguno'
        ]

        return responder(
            sock,
            m,
            '🐸 *PEPE BOT — VENDEDORES* 💚\n\n' + lista.join('\n')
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
    'vendedores',
    'ventashelp'
]

handler.help = [
    'setventas',
    'ventas',
    'setdiamantes',
    'diamantes',
    'setplataformas',
    'plataformas',
    'addventa',
    'deladd',
    'vendedores',
    'ventashelp'
]

handler.tags = ['ventas']
handler.menu = true

export default handler
