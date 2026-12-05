
import fs from 'node:fs'
import path from 'node:path'

const DB_DIR = './database'
const DB_FILE = path.join(DB_DIR, 'ventas-textos.json')

const handler = {}

function leerDB() {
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

function guardarDB(db) {
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2))
}

function obtenerGrupo(db, chat) {
    if (!db[chat]) {
        db[chat] = {
            principal: null,
            vendedores: [],
            textos: {
                ventas: '',
                diamantes: '',
                plataformas: ''
            }
        }
    }

    return db[chat]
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

function extraerTexto(m, args = []) {
    const texto = (
        m.text ||
        m.body ||
        m.message?.conversation ||
        m.message?.extendedTextMessage?.text ||
        args.join(' ')
    ).trim()

    return texto.replace(/^\S+\s*/, '').trim()
}

handler.run = async (sock, m, args = []) => {
    const chat = m.chat || m.key?.remoteJid
    const sender = m.sender || m.key?.participant
    const esGrupo = chat?.endsWith('@g.us')

    if (!esGrupo || !sender) return

    const textoComando = (
        m.text ||
        m.body ||
        m.message?.conversation ||
        m.message?.extendedTextMessage?.text ||
        ''
    ).trim()

    const comando = textoComando
        .split(/\s+/)[0]
        .replace(/^[.!/#]+/, '')
        .toLowerCase()

    const db = leerDB()
    const grupo = obtenerGrupo(db, chat)

    // Si no existe vendedor principal:
    // Solo .ventas muestra aviso.
    // Los demás comandos no responden.
    if (!grupo.principal) {
        if (comando === 'ventas') {
            return m.reply(
                '⚠️ Este grupo aún no tiene un vendedor principal. Un administrador debe configurarlo con .setventas'
            )
        }

        if (
            comando !== 'setventas' &&
            comando !== 'ventashelp'
        ) return
    }

    // AYUDA
    if (comando === 'ventashelp') {
        return m.reply(
`🐸 *SISTEMA DE VENTAS*

.setventas <texto>
.ventas

.setdiamantes <texto>
.diamantes
.deldiamantes

.setplataformas <texto>
.plataformas
.delplataformas

.addventa @usuario
.deladd @usuario
.vendedores

.delventas`
        )
    }

    // CONFIGURAR VENDEDOR PRINCIPAL
    if (comando === 'setventas' && !grupo.principal) {
        if (!(await esAdmin(sock, chat, sender))) {
            return m.reply(
                '❌ Solo los administradores pueden crear el sistema de ventas.'
            )
        }

        const contenido = extraerTexto(m, args)

        if (!contenido) {
            return m.reply('Escribe el texto. Ejemplo: .setventas Vendo cuentas y servicios.')
        }

        grupo.principal = sender
        grupo.textos.ventas = contenido

        guardarDB(db)

        return m.reply(
            `✅ Sistema creado.\n👑 Vendedor principal: @${sender.split('@')[0]}`,
            { mentions: [sender] }
        )
    }

    // A PARTIR DE AQUÍ SE REQUIERE VENDEDOR PRINCIPAL
    if (!grupo.principal) return

    // AGREGAR VENDEDOR
    if (comando === 'addventa') {
        if (sender !== grupo.principal) {
            return m.reply('❌ Solo el vendedor principal puede agregar vendedores.')
        }

        const usuario = obtenerUsuario(m)

        if (!usuario) {
            return m.reply('Menciona o responde al mensaje del usuario.')
        }

        if (usuario === grupo.principal) {
            return m.reply('Ese usuario ya es el vendedor principal.')
        }

        if (grupo.vendedores.includes(usuario)) {
            return m.reply('Ese usuario ya es vendedor.')
        }

        grupo.vendedores.push(usuario)
        guardarDB(db)

        return m.reply(
            `✅ Vendedor agregado: @${usuario.split('@')[0]}`,
            { mentions: [usuario] }
        )
    }

    // ELIMINAR VENDEDOR
    if (comando === 'deladd') {
        if (sender !== grupo.principal) {
            return m.reply('❌ Solo el vendedor principal puede quitar vendedores.')
        }

        const usuario = obtenerUsuario(m)

        if (!usuario) {
            return m.reply('Menciona o responde al mensaje del vendedor.')
        }

        if (usuario === grupo.principal) {
            return m.reply('❌ No puedes eliminar al vendedor principal.')
        }

        if (!grupo.vendedores.includes(usuario)) {
            return m.reply('Ese usuario no está registrado como vendedor.')
        }

        grupo.vendedores = grupo.vendedores.filter(v => v !== usuario)
        guardarDB(db)

        return m.reply(
            `✅ Vendedor eliminado: @${usuario.split('@')[0]}`,
            { mentions: [usuario] }
        )
    }

    // LISTA DE VENDEDORES
    if (comando === 'vendedores') {
        const lista = [
            `👑 Principal: @${grupo.principal.split('@')[0]}`,
            ...grupo.vendedores.map(
                v => `🛍️ Vendedor: @${v.split('@')[0]}`
            )
        ]

        const mentions = [grupo.principal, ...grupo.vendedores]

        return m.reply(
            `🐸 *VENDEDORES DEL GRUPO*\n\n${lista.join('\n')}`,
            { mentions }
        )
    }

    const comandosTexto = {
        setventas: 'ventas',
        setdiamantes: 'diamantes',
        setplataformas: 'plataformas'
    }

    const comandosEliminar = {
        delventas: 'ventas',
        deldiamantes: 'diamantes',
        delplataformas: 'plataformas'
    }

    const comandosMostrar = [
        'ventas',
        'diamantes',
        'plataformas'
    ]

    // GUARDAR O EDITAR TEXTOS
    if (comandosTexto[comando]) {
        if (!tienePermiso(grupo, sender)) {
            return m.reply('❌ Solo el vendedor principal o sus vendedores pueden editar.')
        }

        const tipo = comandosTexto[comando]
        const contenido = extraerTexto(m, args)

        if (!contenido) {
            return m.reply(`Escribe el texto que deseas guardar.`)
        }

        grupo.textos[tipo] = contenido
        guardarDB(db)

        return m.reply(`✅ Texto de ${tipo} guardado correctamente.`)
    }

    // MOSTRAR TEXTOS
    if (comandosMostrar.includes(comando)) {
        const contenido = grupo.textos[comando]

        if (!contenido) {
            return m.reply(`⚠️ Todavía no hay información de ${comando}.`)
        }

        return m.reply(contenido)
    }

    // ELIMINAR TEXTOS
    if (comandosEliminar[comando]) {
        if (!tienePermiso(grupo, sender)) {
            return m.reply('❌ Solo el vendedor principal o sus vendedores pueden eliminar.')
        }

        const tipo = comandosEliminar[comando]

        grupo.textos[tipo] = ''
        guardarDB(db)

        return m.reply(`✅ Texto de ${tipo} eliminado.`)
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
