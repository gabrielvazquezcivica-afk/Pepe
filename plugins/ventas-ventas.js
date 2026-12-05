
import fs from 'node:fs'
import path from 'node:path'
import { downloadMediaMessage } from '@whiskeysockets/baileys'

const DB_DIR = './database'
const DB_FILE = path.join(DB_DIR, 'ventas-textos.json')

const handler = {}

function leerDB() {
    if (!fs.existsSync(DB_DIR)) fs.mkdirSync(DB_DIR, { recursive: true })
    if (!fs.existsSync(DB_FILE)) fs.writeFileSync(DB_FILE, '{}')

    try {
        return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))
    } catch {
        return {}
    }
}

function guardarDB(db) {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2))
}

function obtenerGrupo(db, chat) {
    if (!db[chat]) {
        db[chat] = {
            principal: null,
            vendedores: [],
            textos: {}
        }
    }

    if (!db[chat].vendedores) db[chat].vendedores = []
    if (!db[chat].textos) db[chat].textos = {}

    for (const tipo of ['ventas', 'diamantes', 'plataformas']) {
        const actual = db[chat].textos[tipo]

        if (typeof actual === 'string') {
            db[chat].textos[tipo] = {
                texto: actual,
                imagenes: []
            }
        }

        if (!db[chat].textos[tipo]) {
            db[chat].textos[tipo] = {
                texto: '',
                imagenes: []
            }
        }

        if (!Array.isArray(db[chat].textos[tipo].imagenes)) {
            db[chat].textos[tipo].imagenes = []
        }
    }

    return db[chat]
}

async function reaccion(sock, m, emoji) {
    try {
        await sock.sendMessage(m.chat || m.key.remoteJid, {
            react: {
                text: emoji,
                key: m.key
            }
        })
    } catch {}
}

async function responder(sock, m, texto, extra = {}) {
    return sock.sendMessage(
        m.chat || m.key.remoteJid,
        { text: texto, ...extra },
        { quoted: m }
    )
}

function obtenerTextoMensaje(m) {
    return (
        m.text ||
        m.body ||
        m.message?.conversation ||
        m.message?.extendedTextMessage?.text ||
        m.message?.imageMessage?.caption ||
        m.message?.videoMessage?.caption ||
        ''
    ).trim()
}

function obtenerComando(m) {
    return obtenerTextoMensaje(m)
        .split(/\s+/)[0]
        .replace(/^[.!/#]+/, '')
        .toLowerCase()
}

function obtenerContenido(m) {
    const texto = obtenerTextoMensaje(m)
    return texto.replace(/^\S+\s*/, '').trim()
}

function obtenerContexto(m) {
    return (
        m.message?.extendedTextMessage?.contextInfo ||
        m.message?.imageMessage?.contextInfo ||
        m.message?.videoMessage?.contextInfo ||
        m.message?.documentMessage?.contextInfo ||
        {}
    )
}

function obtenerUsuario(m) {
    const contexto = obtenerContexto(m)

    return (
        m.mentionedJid?.[0] ||
        m.quoted?.sender ||
        m.quoted?.participant ||
        contexto.participant ||
        null
    )
}

function obtenerImagenActual(m) {
    const message = m.message || {}

    return (
        message.imageMessage ||
        message.viewOnceMessage?.message?.imageMessage ||
        message.viewOnceMessageV2?.message?.imageMessage ||
        null
    )
}

function obtenerImagenCitada(m) {
    const citado =
        m.quoted?.message ||
        obtenerContexto(m).quotedMessage

    if (!citado) return null

    return (
        citado.imageMessage ||
        citado.viewOnceMessage?.message?.imageMessage ||
        citado.viewOnceMessageV2?.message?.imageMessage ||
        null
    )
}

async function descargarImagen(sock, m) {
    const imagenActual = obtenerImagenActual(m)
    const imagenCitada = obtenerImagenCitada(m)

    let mensaje

    if (imagenActual) {
        mensaje = m
    } else if (imagenCitada) {
        const contexto = obtenerContexto(m)

        mensaje = {
            key: {
                remoteJid: m.chat || m.key?.remoteJid,
                participant: contexto.participant,
                id: contexto.stanzaId,
                fromMe: false
            },
            message: {
                imageMessage: imagenCitada
            }
        }
    } else {
        return null
    }

    try {
        let buffer

        if (imagenActual && typeof m.download === 'function') {
            buffer = await m.download()
        }

        if (!buffer && !imagenActual && typeof m.quoted?.download === 'function') {
            buffer = await m.quoted.download()
        }

        if (!buffer) {
            buffer = await downloadMediaMessage(
                mensaje,
                'buffer',
                {},
                {
                    logger: sock.logger,
                    reuploadRequest: sock.updateMediaMessage
                }
            )
        }

        if (!buffer) return null

        const media = imagenActual || imagenCitada

        return {
            data: Buffer.from(buffer).toString('base64'),
            mimetype: media.mimetype || 'image/jpeg'
        }
    } catch (error) {
        console.error('[PEPE VENTAS] Error descargando imagen:', error)
        return null
    }
}

async function esAdmin(sock, chat, sender) {
    try {
        const metadata = await sock.groupMetadata(chat)

        const participante = metadata.participants.find(
            p => (p.id || p.jid) === sender
        )

        return ['admin', 'superadmin'].includes(participante?.admin)
    } catch {
        return false
    }
}

function tienePermiso(grupo, sender) {
    return (
        grupo.principal === sender ||
        grupo.vendedores.includes(sender)
    )
}

async function mostrarApartado(sock, m, apartado) {
    if (apartado.texto) {
        await sock.sendMessage(
            m.chat,
            { text: apartado.texto },
            { quoted: m }
        )
    }

    for (const imagen of apartado.imagenes) {
        try {
            await sock.sendMessage(
                m.chat,
                {
                    image: Buffer.from(imagen.data, 'base64'),
                    mimetype: imagen.mimetype || 'image/jpeg'
                },
                { quoted: m }
            )
        } catch (error) {
            console.error('[PEPE VENTAS] Error enviando imagen:', error)
        }
    }

    if (!apartado.texto && apartado.imagenes.length === 0) {
        await responder(sock, m,
            '> ⚠️ Todavía no hay información guardada.')
    }
}

handler.run = async (sock, m, args = []) => {
    const chat = m.chat || m.key?.remoteJid
    const sender = m.sender || m.key?.participant

    if (!chat?.endsWith('@g.us') || !sender) return

    const comando = obtenerComando(m)

    const db = leerDB()
    const grupo = obtenerGrupo(db, chat)

    // SIN VENDEDOR PRINCIPAL
    if (!grupo.principal) {
        if (comando === 'ventas') {
            await reaccion(sock, m, '⚠️')

            return responder(sock, m,
                '> ⚠️ Este grupo aún no tiene vendedor principal.\n> Un administrador debe configurarlo con .setventas')
        }

        if (comando !== 'setventas' && comando !== 'ventashelp') return
    }

    // AYUDA
    if (comando === 'ventashelp') {
        await reaccion(sock, m, '🐸')

        return responder(sock, m,
`> 🐸 *SISTEMA DE VENTAS*

> .setventas <texto>
> .ventas
> .delventas

> .setdiamantes <texto>
> .diamantes
> .deldiamantes

> .setplataformas <texto>
> .plataformas
> .delplataformas

> .addventa @usuario
> .deladd @usuario
> .vendedores

> Para agregar imágenes, responde a ellas con el comando.
> También puedes enviar el comando en la descripción de la imagen.`)
    }

    // CONFIGURAR VENDEDOR PRINCIPAL
    if (comando === 'setventas' && !grupo.principal) {
        if (!(await esAdmin(sock, chat, sender))) {
            await reaccion(sock, m, '❌')
            return responder(sock, m,
                '> ❌ Solo los administradores pueden crear el sistema de ventas.')
        }

        const contenido = obtenerContenido(m)
        const hayImagen = Boolean(
            obtenerImagenActual(m) || obtenerImagenCitada(m)
        )

        let imagen = null

        if (hayImagen) {
            imagen = await descargarImagen(sock, m)

            if (!imagen) {
                await reaccion(sock, m, '❌')
                return responder(sock, m,
                    '> ❌ No pude descargar la imagen.')
            }
        }

        if (!contenido && !imagen) {
            await reaccion(sock, m, '❌')
            return responder(sock, m,
                '> Escribe un texto o manda una imagen con el comando.')
        }

        grupo.principal = sender

        if (contenido) grupo.textos.ventas.texto = contenido
        if (imagen) grupo.textos.ventas.imagenes.push(imagen)

        guardarDB(db)
        await reaccion(sock, m, '✅')

        return responder(sock, m,
            `> ✅ Sistema configurado.\n> 👑 Vendedor principal: @${sender.split('@')[0]}`,
            { mentions: [sender] })
    }

    if (!grupo.principal) return

    // AGREGAR VENDEDOR
    if (comando === 'addventa') {
        if (sender !== grupo.principal) {
            await reaccion(sock, m, '❌')
            return responder(sock, m,
                '> ❌ Solo el vendedor principal puede agregar vendedores.')
        }

        const usuario = obtenerUsuario(m)

        if (!usuario) {
            await reaccion(sock, m, '❌')
            return responder(sock, m,
                '> Menciona o responde al mensaje del usuario.')
        }

        if (usuario === grupo.principal || grupo.vendedores.includes(usuario)) {
            await reaccion(sock, m, '⚠️')
            return responder(sock, m,
                '> ⚠️ Ese usuario ya está registrado.')
        }

        grupo.vendedores.push(usuario)
        guardarDB(db)

        await reaccion(sock, m, '✅')

        return responder(sock, m,
            `> ✅ Vendedor agregado: @${usuario.split('@')[0]}`,
            { mentions: [usuario] })
    }

    // QUITAR VENDEDOR
    if (comando === 'deladd') {
        if (sender !== grupo.principal) {
            await reaccion(sock, m, '❌')
            return responder(sock, m,
                '> ❌ Solo el vendedor principal puede quitar vendedores.')
        }

        const usuario = obtenerUsuario(m)

        if (!usuario) {
            await reaccion(sock, m, '❌')
            return responder(sock, m,
                '> Menciona o responde al vendedor.')
        }

        if (usuario === grupo.principal) {
            await reaccion(sock, m, '❌')
            return responder(sock, m,
                '> ❌ No puedes eliminar al vendedor principal.')
        }

        if (!grupo.vendedores.includes(usuario)) {
            await reaccion(sock, m, '⚠️')
            return responder(sock, m,
                '> ⚠️ Ese usuario no está registrado.')
        }

        grupo.vendedores = grupo.vendedores.filter(v => v !== usuario)
        guardarDB(db)

        await reaccion(sock, m, '✅')

        return responder(sock, m,
            `> ✅ Vendedor eliminado: @${usuario.split('@')[0]}`,
            { mentions: [usuario] })
    }

    // LISTA DE VENDEDORES
    if (comando === 'vendedores') {
        const lista = [
            `> 👑 Principal: @${grupo.principal.split('@')[0]}`,
            ...grupo.vendedores.map(
                v => `> 🛍️ Vendedor: @${v.split('@')[0]}`
            )
        ]

        await reaccion(sock, m, '✅')

        return responder(sock, m,
            `🐸 *VENDEDORES DEL GRUPO*\n\n${lista.join('\n')}`,
            { mentions: [grupo.principal, ...grupo.vendedores] })
    }

    const guardar = {
        setventas: 'ventas',
        setdiamantes: 'diamantes',
        setplataformas: 'plataformas'
    }

    const mostrar = ['ventas', 'diamantes', 'plataformas']

    const eliminar = {
        delventas: 'ventas',
        deldiamantes: 'diamantes',
        delplataformas: 'plataformas'
    }

    // GUARDAR TEXTO E IMÁGENES
    if (guardar[comando]) {
        if (!tienePermiso(grupo, sender)) {
            await reaccion(sock, m, '❌')
            return responder(sock, m,
                '> ❌ Solo el vendedor principal o sus vendedores pueden editar.')
        }

        const tipo = guardar[comando]
        const contenido = obtenerContenido(m)

        const hayImagen = Boolean(
            obtenerImagenActual(m) || obtenerImagenCitada(m)
        )

        let imagen = null

        if (hayImagen) {
            imagen = await descargarImagen(sock, m)

            if (!imagen) {
                await reaccion(sock, m, '❌')
                return responder(sock, m,
                    '> ❌ No pude descargar la imagen. Intenta nuevamente.')
            }
        }

        if (!contenido && !imagen) {
            await reaccion(sock, m, '❌')
            return responder(sock, m,
                '> Escribe un texto o manda una imagen con el comando.')
        }

        // Solo reemplaza el texto si se escribió uno nuevo.
        if (contenido) {
            grupo.textos[tipo].texto = contenido
        }

        // Las imágenes se acumulan.
        if (imagen) {
            grupo.textos[tipo].imagenes.push(imagen)
        }

        guardarDB(db)
        await reaccion(sock, m, '✅')

        return responder(sock, m,
            `> ✅ ${tipo} actualizado.\n> 📝 Texto: ${grupo.textos[tipo].texto ? 'Guardado' : 'Sin texto'}\n> 🖼️ Imágenes guardadas: ${grupo.textos[tipo].imagenes.length}`)
    }

    // MOSTRAR INFORMACIÓN
    if (mostrar.includes(comando)) {
        await reaccion(sock, m, '🔎')

        return mostrarApartado(sock, m, grupo.textos[comando])
    }

    // ELIMINAR INFORMACIÓN E IMÁGENES
    if (eliminar[comando]) {
        if (!tienePermiso(grupo, sender)) {
            await reaccion(sock, m, '❌')
            return responder(sock, m,
                '> ❌ Solo el vendedor principal o sus vendedores pueden eliminar.')
        }

        const tipo = eliminar[comando]

        grupo.textos[tipo] = {
            texto: '',
            imagenes: []
        }

        guardarDB(db)
        await reaccion(sock, m, '🗑️')

        return responder(sock, m,
            `> ✅ Información e imágenes de ${tipo} eliminadas.`)
    }
}

handler.command = [
    'ventashelp',
    'setventas', 'ventas', 'delventas',
    'setdiamantes', 'diamantes', 'deldiamantes',
    'setplataformas', 'plataformas', 'delplataformas',
    'addventa', 'deladd', 'vendedores'
]

handler.help = ['ventashelp']
handler.tags = ['ventas']
handler.menu = true

export default handler
