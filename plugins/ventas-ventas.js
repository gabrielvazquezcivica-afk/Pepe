
import fs from 'node:fs'
import path from 'node:path'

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
            textos: {
                ventas: { texto: '', imagenes: [] },
                diamantes: { texto: '', imagenes: [] },
                plataformas: { texto: '', imagenes: [] }
            }
        }
    }

    // Compatibilidad con la estructura anterior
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

function obtenerUsuario(m) {
    return (
        m.mentionedJid?.[0] ||
        m.quoted?.sender ||
        m.quoted?.participant ||
        m.message?.extendedTextMessage?.contextInfo?.participant ||
        null
    )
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

function obtenerTexto(m, args = []) {
    const texto = (
        m.text ||
        m.body ||
        m.message?.conversation ||
        m.message?.extendedTextMessage?.text ||
        args.join(' ')
    ).trim()

    return texto.replace(/^\S+\s*/, '').trim()
}

function obtenerMensajeCitado(m) {
    return (
        m.quoted?.message ||
        m.message?.extendedTextMessage?.contextInfo?.quotedMessage ||
        null
    )
}

function esImagenCitada(m) {
    const citado = obtenerMensajeCitado(m)

    return Boolean(
        citado?.imageMessage ||
        m.quoted?.mimetype?.startsWith('image/')
    )
}

async function descargarImagen(m) {
    if (!m.quoted) return null

    if (typeof m.quoted.download === 'function') {
        const buffer = await m.quoted.download()

        if (buffer) {
            return {
                data: Buffer.from(buffer).toString('base64'),
                mimetype: m.quoted.mimetype || 'image/jpeg'
            }
        }
    }

    return null
}

async function enviarTextoEImagenes(sock, chat, apartado) {
    if (apartado.texto) {
        await sock.sendMessage(chat, {
            text: apartado.texto
        })
    }

    for (const imagen of apartado.imagenes) {
        try {
            await sock.sendMessage(chat, {
                image: Buffer.from(imagen.data, 'base64'),
                mimetype: imagen.mimetype || 'image/jpeg'
            })
        } catch {}
    }

    if (!apartado.texto && apartado.imagenes.length === 0) {
        await sock.sendMessage(chat, {
            text: '> ⚠️ Todavía no hay información guardada.'
        })
    }
}

handler.run = async (sock, m, args = []) => {
    const chat = m.chat || m.key?.remoteJid
    const sender = m.sender || m.key?.participant

    if (!chat?.endsWith('@g.us') || !sender) return

    const mensaje = (
        m.text ||
        m.body ||
        m.message?.conversation ||
        m.message?.extendedTextMessage?.text ||
        ''
    ).trim()

    const comando = mensaje
        .split(/\s+/)[0]
        .replace(/^[.!/#]+/, '')
        .toLowerCase()

    const db = leerDB()
    const grupo = obtenerGrupo(db, chat)

    // Sin vendedor principal
    if (!grupo.principal) {
        if (comando === 'ventas') {
            await reaccion(sock, m, '⚠️')
            return m.reply(
                '> ⚠️ Este grupo aún no tiene vendedor principal.\n> Un administrador debe configurarlo con .setventas'
            )
        }

        if (
            comando !== 'setventas' &&
            comando !== 'ventashelp'
        ) return
    }

    // AYUDA
    if (comando === 'ventashelp') {
        await reaccion(sock, m, '🐸')

        return m.reply(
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

> Para agregar imágenes, responde a una imagen con el comando correspondiente.`
        )
    }

    // CREAR SISTEMA Y VENDEDOR PRINCIPAL
    if (comando === 'setventas' && !grupo.principal) {
        if (!(await esAdmin(sock, chat, sender))) {
            await reaccion(sock, m, '❌')
            return m.reply(
                '> ❌ Solo los administradores pueden crear el sistema de ventas.'
            )
        }

        const contenido = obtenerTexto(m, args)
        let imagen = null

        if (esImagenCitada(m)) {
            try {
                imagen = await descargarImagen(m)
            } catch {}
        }

        if (!contenido && !imagen) {
            await reaccion(sock, m, '❌')
            return m.reply(
                '> Escribe el texto o responde a una imagen.'
            )
        }

        grupo.principal = sender

        if (contenido) {
            grupo.textos.ventas.texto = contenido
        }

        if (imagen) {
            grupo.textos.ventas.imagenes.push(imagen)
        }

        guardarDB(db)
        await reaccion(sock, m, '✅')

        return m.reply(
            `> ✅ Sistema de ventas configurado.\n> 👑 Vendedor principal: @${sender.split('@')[0]}`,
            { mentions: [sender] }
        )
    }

    if (!grupo.principal) return

    // AGREGAR VENDEDOR
    if (comando === 'addventa') {
        if (sender !== grupo.principal) {
            await reaccion(sock, m, '❌')
            return m.reply('> ❌ Solo el vendedor principal puede agregar vendedores.')
        }

        const usuario = obtenerUsuario(m)

        if (!usuario) {
            await reaccion(sock, m, '❌')
            return m.reply('> Menciona o responde al mensaje del usuario.')
        }

        if (usuario === grupo.principal || grupo.vendedores.includes(usuario)) {
            await reaccion(sock, m, '⚠️')
            return m.reply('> ⚠️ Ese usuario ya está registrado.')
        }

        grupo.vendedores.push(usuario)
        guardarDB(db)

        await reaccion(sock, m, '✅')

        return m.reply(
            `> ✅ Vendedor agregado: @${usuario.split('@')[0]}`,
            { mentions: [usuario] }
        )
    }

    // ELIMINAR VENDEDOR
    if (comando === 'deladd') {
        if (sender !== grupo.principal) {
            await reaccion(sock, m, '❌')
            return m.reply('> ❌ Solo el vendedor principal puede quitar vendedores.')
        }

        const usuario = obtenerUsuario(m)

        if (!usuario) {
            await reaccion(sock, m, '❌')
            return m.reply('> Menciona o responde al vendedor.')
        }

        if (usuario === grupo.principal) {
            await reaccion(sock, m, '❌')
            return m.reply('> ❌ No puedes eliminar al vendedor principal.')
        }

        if (!grupo.vendedores.includes(usuario)) {
            await reaccion(sock, m, '⚠️')
            return m.reply('> Ese usuario no está registrado.')
        }

        grupo.vendedores = grupo.vendedores.filter(v => v !== usuario)
        guardarDB(db)

        await reaccion(sock, m, '✅')

        return m.reply(
            `> ✅ Vendedor eliminado: @${usuario.split('@')[0]}`,
            { mentions: [usuario] }
        )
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

        return m.reply(
            `🐸 *VENDEDORES DEL GRUPO*\n\n${lista.join('\n')}`,
            { mentions: [grupo.principal, ...grupo.vendedores] }
        )
    }

    const guardar = {
        setventas: 'ventas',
        setdiamantes: 'diamantes',
        setplataformas: 'plataformas'
    }

    const mostrar = [
        'ventas',
        'diamantes',
        'plataformas'
    ]

    const eliminar = {
        delventas: 'ventas',
        deldiamantes: 'diamantes',
        delplataformas: 'plataformas'
    }

    // GUARDAR TEXTO E IMÁGENES
    if (guardar[comando]) {
        if (!tienePermiso(grupo, sender)) {
            await reaccion(sock, m, '❌')
            return m.reply(
                '> ❌ Solo el vendedor principal o sus vendedores pueden editar.'
            )
        }

        const tipo = guardar[comando]
        const contenido = obtenerTexto(m, args)

        let imagen = null

        if (esImagenCitada(m)) {
            try {
                imagen = await descargarImagen(m)
            } catch {}
        }

        if (!contenido && !imagen) {
            await reaccion(sock, m, '❌')
            return m.reply(
                '> Escribe un texto o responde a una imagen para agregarla.'
            )
        }

        if (contenido) {
            grupo.textos[tipo].texto = contenido
        }

        if (imagen) {
            grupo.textos[tipo].imagenes.push(imagen)
        }

        guardarDB(db)
        await reaccion(sock, m, '✅')

        return m.reply(
            `> ✅ Información de ${tipo} guardada.\n> 🖼️ Imágenes: ${grupo.textos[tipo].imagenes.length}`
        )
    }

    // MOSTRAR TEXTO E IMÁGENES
    if (mostrar.includes(comando)) {
        await reaccion(sock, m, '🔎')

        return enviarTextoEImagenes(
            sock,
            chat,
            grupo.textos[comando]
        )
    }

    // ELIMINAR TEXTO E IMÁGENES
    if (eliminar[comando]) {
        if (!tienePermiso(grupo, sender)) {
            await reaccion(sock, m, '❌')
            return m.reply(
                '> ❌ Solo el vendedor principal o sus vendedores pueden eliminar.'
            )
        }

        const tipo = eliminar[comando]

        grupo.textos[tipo] = {
            texto: '',
            imagenes: []
        }

        guardarDB(db)
        await reaccion(sock, m, '🗑️')

        return m.reply(
            `> ✅ Información e imágenes de ${tipo} eliminadas.`
        )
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
