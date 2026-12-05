
import fs from 'node:fs'
import path from 'node:path'

const DB_DIR = './database'
const DB_FILE = path.join(DB_DIR, 'ventas-textos.json')

const handler = {}

if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true })
}

function leerDB() {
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

function numero(id) {
    return id.split('@')[0].split(':')[0]
}

function mencionar(id) {
    return `@${numero(id)}`
}

function obtenerUsuario(m) {
    const mencionado = m.mentionedJid?.[0]
    if (mencionado) return mencionado

    return (
        m.quoted?.sender ||
        m.quoted?.participant ||
        m.message?.extendedTextMessage?.contextInfo?.participant ||
        m.message?.imageMessage?.contextInfo?.participant ||
        m.message?.videoMessage?.contextInfo?.participant ||
        null
    )
}

async function esAdmin(sock, chat, sender) {
    const metadata = await sock.groupMetadata(chat)

    const participante = metadata.participants.find(p =>
        (p.id || p.jid) === sender
    )

    return participante?.admin === 'admin' ||
        participante?.admin === 'superadmin'
}

function tienePermiso(grupo, sender) {
    return grupo.principal === sender ||
        grupo.vendedores.includes(sender)
}

function avisoPermisos() {
    return `❌ *ACCESO DENEGADO*

Solamente el vendedor principal o los vendedores autorizados con .addventa pueden editar o borrar la información.`
}

function avisoPrincipal(grupo) {
    return `❌ *ACCESO DENEGADO*

Solamente el vendedor principal puede administrar los vendedores.

👑 Vendedor principal: ${mencionar(grupo.principal)}`
}

function extraerTexto(m, comando, args) {
    const texto = m.text ||
        m.body ||
        m.message?.conversation ||
        m.message?.extendedTextMessage?.text ||
        ''

    if (texto) {
        const primeraPalabra = texto.trim().split(/\s+/)[0]

        if (
            primeraPalabra.replace(/^[.!/#]/, '').toLowerCase() === comando
        ) {
            return texto.trim().replace(/^\S+\s*/, '').trim()
        }
    }

    return args.join(' ').trim()
}

handler.run = async (sock, m, args = []) => {
    const chat = m.chat
    const sender = m.sender
    const comando = (m.command || '').toLowerCase()

    if (!chat?.endsWith('@g.us')) {
        return m.reply('❌ Este sistema solamente funciona en grupos.')
    }

    const db = leerDB()
    const grupo = obtenerGrupo(db, chat)

    const comandosTexto = {
        setventas: 'ventas',
        setdiamantes: 'diamantes',
        setplataformas: 'plataformas'
    }

    const comandosMostrar = {
        ventas: 'ventas',
        diamantes: 'diamantes',
        plataformas: 'plataformas'
    }

    const comandosBorrar = {
        delventas: 'ventas',
        deldiamantes: 'diamantes',
        delplataformas: 'plataformas'
    }

    // Ayuda
    if (comando === 'ventashelp') {
        return m.reply(
            `🐸💚 *PEPE BOT | SISTEMA DE VENTAS*

*TEXTOS*
.setventas texto
.ventas
.delventas

.setdiamantes texto
.diamantes
.deldiamantes

.setplataformas texto
.plataformas
.delplataformas

*VENDEDORES*
.addventa @usuario
.deladd @usuario
.vendedores`
        )
    }

    // Crear sistema y registrar vendedor principal
    if (comando === 'setventas' && !grupo.principal) {
        let admin

        try {
            admin = await esAdmin(sock, chat, sender)
        } catch {
            return m.reply('❌ No pude comprobar los permisos del grupo.')
        }

        if (!admin) {
            return m.reply(
                `❌ *NO TIENES PERMISO*

Solamente los administradores del grupo pueden crear el sistema de ventas.

👮 Solicita a un administrador que configure el sistema.`
            )
        }

        const texto = extraerTexto(m, comando, args)

        if (!texto) {
            return m.reply(
                `⚠️ Escribe la información después de .setventas.\n\nEjemplo:\n.setventas Aquí está nuestra lista de ventas.`
            )
        }

        grupo.principal = sender
        grupo.textos.ventas = texto

        guardarDB(db)

        return m.reply(
            `🐸💚 *SISTEMA DE VENTAS ACTIVADO*

👑 *VENDEDOR PRINCIPAL:*
${mencionar(sender)}

✅ Sistema creado correctamente.

🔐 El vendedor principal puede:
• Editar los textos.
• Borrar los textos.
• Agregar vendedores.
• Eliminar vendedores.

💚 Los vendedores autorizados también pueden editar y borrar la información.`,
            null,
            { mentions: [sender] }
        )
    }

    // Agregar vendedor
    if (comando === 'addventa') {
        if (!grupo.principal) {
            return m.reply('❌ Primero un administrador debe configurar el sistema con .setventas.')
        }

        if (sender !== grupo.principal) {
            return m.reply(avisoPrincipal(grupo), null, {
                mentions: [grupo.principal]
            })
        }

        const usuario = obtenerUsuario(m)

        if (!usuario) {
            return m.reply('⚠️ Menciona o responde al mensaje de la persona que quieres agregar.')
        }

        if (usuario === grupo.principal) {
            return m.reply('⚠️ Esa persona ya es el vendedor principal.')
        }

        if (grupo.vendedores.includes(usuario)) {
            return m.reply('⚠️ Este usuario ya está autorizado.')
        }

        grupo.vendedores.push(usuario)
        guardarDB(db)

        return m.reply(
            `✅ *VENDEDOR AGREGADO*

👤 Vendedor: ${mencionar(usuario)}

Ahora puede editar y borrar los textos de ventas, diamantes y plataformas de este grupo.`,
            null,
            { mentions: [usuario] }
        )
    }

    // Eliminar vendedor
    if (comando === 'deladd') {
        if (!grupo.principal) {
            return m.reply('❌ Todavía no existe un vendedor principal.')
        }

        if (sender !== grupo.principal) {
            return m.reply(avisoPrincipal(grupo), null, {
                mentions: [grupo.principal]
            })
        }

        const usuario = obtenerUsuario(m)

        if (!usuario) {
            return m.reply('⚠️ Menciona o responde al mensaje del vendedor que quieres quitar.')
        }

        if (usuario === grupo.principal) {
            return m.reply('❌ No puedes eliminar al vendedor principal.')
        }

        if (!grupo.vendedores.includes(usuario)) {
            return m.reply('❌ Ese usuario no está registrado como vendedor.')
        }

        grupo.vendedores = grupo.vendedores.filter(v => v !== usuario)
        guardarDB(db)

        return m.reply(
            `🗑️ *VENDEDOR ELIMINADO*

👤 ${mencionar(usuario)}
Ya no puede modificar los textos de este grupo.`,
            null,
            { mentions: [usuario] }
        )
    }

    // Mostrar vendedores
    if (comando === 'vendedores') {
        if (!grupo.principal) {
            return m.reply('❌ Todavía no se ha configurado el sistema.')
        }

        let texto = `🐸💚 *VENDEDORES DEL GRUPO*\n\n`
        texto += `👑 *Vendedor principal:*\n${mencionar(grupo.principal)}\n\n`
        texto += `💚 *Vendedores autorizados:*\n`

        if (!grupo.vendedores.length) {
            texto += 'No hay vendedores agregados.'
        } else {
            for (const vendedor of grupo.vendedores) {
                texto += `• ${mencionar(vendedor)}\n`
            }
        }

        return m.reply(texto, null, {
            mentions: [grupo.principal, ...grupo.vendedores]
        })
    }

    // Mostrar textos
    if (comandosMostrar[comando]) {
        const tipo = comandosMostrar[comando]
        const texto = grupo.textos[tipo]

        if (!texto) {
            return m.reply(`❌ Todavía no hay información guardada de ${tipo}.`)
        }

        return m.reply(
            `🐸💚 *${tipo.toUpperCase()}*\n\n${texto}`
        )
    }

    // Crear o editar textos
    if (comandosTexto[comando]) {
        if (!grupo.principal) {
            return m.reply('❌ Un administrador debe configurar primero el sistema con .setventas.')
        }

        if (!tienePermiso(grupo, sender)) {
            return m.reply(avisoPermisos())
        }

        const tipo = comandosTexto[comando]
        const texto = extraerTexto(m, comando, args)

        if (!texto) {
            return m.reply(
                `⚠️ Escribe el texto que quieres guardar.\n\nEjemplo:\n.${comando} Aquí va tu información.`
            )
        }

        grupo.textos[tipo] = texto
        guardarDB(db)

        return m.reply(
            `✅ *INFORMACIÓN ACTUALIZADA*

📁 Apartado: ${tipo.toUpperCase()}
👤 Modificado por: ${mencionar(sender)}

🐸 La información se guardó correctamente.`,
            null,
            { mentions: [sender] }
        )
    }

    // Borrar textos
    if (comandosBorrar[comando]) {
        if (!grupo.principal) {
            return m.reply('❌ Todavía no existe un sistema de ventas.')
        }

        if (!tienePermiso(grupo, sender)) {
            return m.reply(avisoPermisos())
        }

        const tipo = comandosBorrar[comando]

        if (!grupo.textos[tipo]) {
            return m.reply(`❌ No hay información guardada en ${tipo}.`)
        }

        grupo.textos[tipo] = ''
        guardarDB(db)

        return m.reply(
            `🗑️ *INFORMACIÓN ELIMINADA*

Se borró el apartado ${tipo.toUpperCase()}.`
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
