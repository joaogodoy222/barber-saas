// EasyGend | Verificação em duas etapas com Supabase Auth
const egSeguranca = (() => {
    "use strict";
    const auth = supabaseV2.auth;
    let ativo = null;
    function resultado(r) {
        if (r?.error || !r?.data) throw new Error("Falha ao validar a sessão.");
        return r.data;
    }
    async function estado(conta) {
        const usuario = resultado(await auth.getUser()).user;
        if (!conta || usuario?.id !== conta) throw new Error("A conta mudou.");
        const fatores = (usuario.factors || []).filter(f => f.status === "verified");
        const nivel = resultado(await auth.mfa.getAuthenticatorAssuranceLevel());
        const atual = resultado(await auth.getSession()).session;
        if (atual?.user?.id !== conta) throw new Error("Sessão encerrada.");
        return {
            fatores: fatores.filter(f => f.factor_type === "totp"),
            pendente: (fatores.length > 0 || nivel.nextLevel === "aal2") && nivel.currentLevel !== "aal2",
            forte: nivel.currentLevel === "aal2", atual
        };
    }
    function abrir(conta, ajustes = false) {
        if (ativo) return ativo;
        ativo = fluxo(conta, ajustes).finally(() => { ativo = null; });
        return ativo;
    }
    async function fluxo(conta, ajustes) {
        let inicio;
        try {
            inicio = await estado(conta);
            if (!ajustes && !inicio.pendente) return inicio.atual;
        } catch { inicio = null; }
        const d = document.createElement("dialog");
        d.id = "eg67";
        d.setAttribute("aria-labelledby", "eg67-titulo");
        d.innerHTML = `
        <style>
        #eg67{box-sizing:border-box;color-scheme:light;margin:auto;padding:0;width:min(420px,94vw);max-height:92dvh;border:0;border-radius:20px;background:white;color:#172443;box-shadow:0 20px 65px #11285044;font:15px/1.48 system-ui;text-align:left;overflow:auto}
        #eg67::backdrop{background:#091735aa;backdrop-filter:blur(4px)}
        #eg67 form{display:grid;gap:13px;padding:clamp(18px,5vw,28px);margin:0}
        #eg67 h2{font:700 23px/1.16 system-ui;letter-spacing:-.6px;color:#172443;margin:0}
        #eg67 p{font:inherit;color:#495976;margin:0}
        #eg67 small{font-size:11px;font-weight:800;color:#2e56b3;letter-spacing:1.5px}
        #eg67 section{display:grid;gap:12px;min-width:0}
        #eg67 button,#eg67 input,#eg67 select{width:100%;min-height:44px;box-sizing:border-box;font:600 15px system-ui;border-radius:10px;padding:10px;border:1px solid #d0d9ec;color:#1a335b;background:#fff}
        #eg67 input{text-align:center;font:600 22px monospace;letter-spacing:6px}
        #eg67 button{cursor:pointer}#eg67 button:disabled{opacity:.55}
        #eg67 .principal{background:#254fc5;color:white;border-color:#254fc5}
        #eg67 .remover{color:#a32b36}
        #eg67 img{margin:auto;width:min(200px,80%);height:auto}
        #eg67 code{display:block;overflow-wrap:anywhere;padding:10px;background:#eff4fe}
        #eg67 [role=alert]{color:#a32b36;font-size:14px}
        #eg67 [role=alert]:empty{display:none}
        </style>
        <form><small>EASYGEND · SEGURANÇA</small><h2 id="eg67-titulo"></h2>
        <section></section><p role="alert"></p><footer></footer></form>`;
        document.body.append(d);
        const form=d.querySelector("form"), corpo=d.querySelector("section"), msg=d.querySelector("[role=alert]");
        const rodape=d.querySelector("footer");
        let novo=null, ocupado=false, enviar=null, bloqueado=!ajustes, encerrar;
        const pronto = new Promise(resolve => encerrar=resolve);
        function sair(valor=null) {
            if (!d.isConnected) return;
            d.close(); d.replaceChildren(); d.remove(); encerrar(valor);
        }
        function linha(tag, texto, pai=corpo) {
            const item=document.createElement(tag); item.textContent=texto; pai.append(item); return item;
        }
        function pagina(titulo, texto) {
            d.querySelector("h2").textContent=titulo;
            corpo.replaceChildren(); rodape.replaceChildren(); msg.textContent=""; enviar=null;
            linha("p", texto); d.scrollTop=0;
        }
        async function executar(fn) {
            if (ocupado || !d.isConnected) return;
            ocupado=true; msg.textContent="";
            d.querySelectorAll("button,input,select").forEach(el=>el.disabled=true);
            try { await fn(); }
            catch { msg.textContent="Não foi possível concluir. Confira sua conexão e tente novamente."; }
            finally {
                ocupado=false; d.querySelectorAll("button,input,select").forEach(el=>el.disabled=false);
                d.querySelector("input")?.focus();
            }
        }
        function botao(nome, acao, estilo="", pai=corpo) {
            const b=linha("button",nome,pai); b.type="button"; b.className=estilo;
            b.onclick=()=>executar(acao); return b;
        }
        async function cancelar() {
            if (bloqueado) {
                const r=await auth.signOut({scope:"local"});
                if (r.error) throw r.error;
                sair(); window.location.replace(window.location.pathname); return;
            }
            if (novo) {
                const id=novo; novo=null;
                try { await auth.mfa.unenroll({factorId:id}); } catch {}
            }
            sair();
        }
        function fim() { botao(bloqueado?"Sair da conta":novo?"Cancelar ativação":"Fechar",cancelar,"",rodape); }
        d.oncancel=e=>{ e.preventDefault(); if(!bloqueado) executar(cancelar); };
        form.onsubmit=e=>{e.preventDefault(); if(enviar) executar(enviar);};
        function codigo(identificador, sucesso, texto="Confirmar código") {
            const label=linha("label","Código de 6 dígitos");
            const input=linha("input","",label);
            input.type="text"; input.inputMode="numeric"; input.pattern="[0-9]{6}";
            input.autocomplete="one-time-code"; input.maxLength=6; input.required=true;
            enviar=async()=>{
                const code=input.value.trim(); input.value="";
                if(!/^[0-9]{6}$/.test(code)){ msg.textContent="Digite os seis números do aplicativo.";return; }
                const fator=identificador();
                const atual=resultado(await auth.getSession()).session;
                if(atual?.user?.id!==conta || !d.isConnected) throw Error();
                const r=await auth.mfa.challengeAndVerify({factorId:fator,code});
                if(r.error){
                    msg.textContent=r.error.status===429?"Aguarde antes de tentar de novo.":"Código recusado ou expirado. Aguarde um novo código no aplicativo.";
                    return;
                }
                if (!d.isConnected) return;
                if (novo===fator) {
                    novo=null;
                    pagina("Verificação recebida","Aguarde a confirmação da sessão.");
                    botao("Consultar novamente",recarregar);
                    fim();
                }
                const e=await estado(conta);
                if(!e.forte || !e.fatores.some(f=>f.id===fator)) throw Error();
                await sucesso(e);
            };
            const b=linha("button",texto);b.type="submit";b.className="principal";fim();
        }
        const nome=(f,i)=>f.friendly_name || "Autenticador "+(i+1);
        function desafiar(e) {
            bloqueado=true;
            pagina("Confirme sua entrada","Abra o aplicativo autenticador e informe o código do EasyGend.");
            if(!e.fatores.length){
                linha("p","Não encontrei um autenticador compatível. Solicite ajuda ao responsável pela conta.");
                botao("Tentar de novo",recarregar);fim();return;
            }
            const seletor=linha("select","");seletor.setAttribute("aria-label","Autenticador");
            e.fatores.forEach((f,i)=>linha("option",nome(f,i),seletor).value=f.id);
            if(e.fatores.length===1)seletor.hidden=true;
            linha("p","Perdeu o celular? Use o autenticador de reserva ou solicite a recuperação ao suporte. Nunca compartilhe códigos.");
            codigo(()=>seletor.value, s=>{ if(ajustes){bloqueado=false;gerenciar(s);}else sair(s.atual); },"Entrar");
        }
        async function adicionar(){
            const e=await estado(conta);
            if(e.pendente) return desafiar(e);
            const r=await supabaseV2.rpc("eg_mfa_pronto_v1");
            if (!d.isConnected || r.error || r.data!==true) {
                msg.textContent="A proteção no servidor ainda não está disponível. Tente novamente mais tarde.";return;
            }
            const nomeLivre=e.fatores.length ? 'Reserva' : 'Principal';
            const item=resultado(await auth.mfa.enroll({factorType:"totp",issuer:"EasyGend",friendlyName:nomeLivre+" · "+new Date().toLocaleString("pt-BR")}));
            if(!d.isConnected)return;
            novo=item.id;
            pagina("Vincule o aplicativo","No autenticador, leia o QR Code. Se estiver no mesmo celular, use a chave abaixo. Nunca envie uma foto desta tela.");
            if(/^data:image\/svg\+xml[,;]/i.test(item.totp.qr_code)){
                const img=linha("img",""); img.alt="QR Code de ativação"; img.src=item.totp.qr_code;
            }
            const detalhes=linha("details","");linha("summary","Mostrar chave de configuração",detalhes);
            linha("code",item.totp.secret,detalhes);
            codigo(()=>item.id,s=>gerenciar(s,"Autenticador confirmado."),"Ativar proteção");
        }
        function remover(e,f,i) {
            const ultimo=e.fatores.length===1;
            pagina(ultimo?"Desativar a proteção?":"Remover autenticador?",
                (ultimo?"Sem este fator, a entrada usará apenas a senha. ":"Você vai remover "+nome(f,i)+". ")+"Confirme com um código atual.");
            const op=linha("select","");op.setAttribute("aria-label","Confirmar usando");
            e.fatores.forEach((v,n)=>linha("option",nome(v,n),op).value=v.id);
            codigo(()=>op.value,async ()=>{
                resultado(await auth.mfa.unenroll({factorId:f.id}));
                const r=await auth.refreshSession();
                if (r.error) { window.location.reload();return; }
                await recarregar();
            },ultimo?"Confirmar desativação":"Confirmar remoção");
        }
        function gerenciar(e,aviso="") {
            if (e.pendente) return desafiar(e);
            const n=e.fatores.length;
            pagina("Verificação em duas etapas",aviso|| (n?"Proteção ativa.":"Adicione um código temporário à senha para proteger seu acesso."));
            linha("p",n>1?"Guarde o segundo autenticador em outro dispositivo seguro.":"Cadastre também um autenticador de reserva em outro dispositivo. A redefinição de senha não substitui o segundo fator.");
            if(n<2)botao(n?"Adicionar reserva":"Configurar autenticador",adicionar,"principal");
            e.fatores.forEach((f,i)=>botao("Remover "+nome(f,i),()=>remover(e,f,i),"remover"));
            fim();
        }
        async function recarregar() {
            const e=await estado(conta);
            if(e.pendente)desafiar(e);else if(ajustes)gerenciar(e);else sair(e.atual);
        }
        d.showModal();
        if (!inicio) {
            pagina("Confira a conexão","Não foi possível confirmar a segurança da conta.");
            botao("Tentar de novo",recarregar,"principal");fim();
        } else if(ajustes) gerenciar(inicio);else desafiar(inicio);
        d.querySelector("input")?.focus();
        const listener=auth.onAuthStateChange((ev,s)=>{
            if(ev==="SIGNED_OUT" || (s?.user?.id && s.user.id!==conta)) sair();
        });
        try { return await pronto; }
        finally { listener.data.subscription.unsubscribe(); }
    }
    return { abrir };
})();

document.addEventListener("DOMContentLoaded", function () {

    // =====================================================
    // ELEMENTOS PRINCIPAIS
    // =====================================================

    const loginAdmin =
        document.querySelector("#login-admin");

    const painelAdmin =
        document.querySelector("#painel-admin");

    const formLogin =
        document.querySelector("#form-login-admin");

    const emailAdmin =
        document.querySelector("#email-admin");

    const senhaAdmin =
        document.querySelector("#senha-admin");

    const botaoLogin =
        document.querySelector("#botao-login");

    const mensagemLogin =
        document.querySelector("#mensagem-login");

    const botaoSair =
        document.querySelector("#botao-sair-admin");

    const itensMenu =
        document.querySelectorAll(".admin-menu-item");

    const paginas =
        document.querySelectorAll(".pagina-admin");

    const atalhosPagina =
        document.querySelectorAll("[data-atalho-pagina]");


    // =====================================================
    // ESTADO
    // =====================================================

    let usuarioAtual = null;
    let inicializando = false;


    // =====================================================
    // AUXILIARES
    // =====================================================

    function mostrarMensagemLogin(
        mensagem = "",
        tipo = ""
    ) {

        if (!mensagemLogin) {
            return;
        }

        mensagemLogin.textContent = mensagem;

        mensagemLogin.classList.remove(
            "erro",
            "sucesso"
        );

        if (tipo) {
            mensagemLogin.classList.add(tipo);
        }
    }


    function gerarIniciais(nome) {

        const partes =
            String(nome || "")
                .trim()
                .split(/\s+/)
                .filter(Boolean);

        if (!partes.length) {
            return "B";
        }

        if (partes.length === 1) {
            return partes[0]
                .slice(0, 2)
                .toUpperCase();
        }

        return (
            partes[0][0] +
            partes[partes.length - 1][0]
        ).toUpperCase();
    }


    function mostrarSomenteBlocoLogin() {

        if (window.adminOnboarding?.mostrarLogin) {
            window.adminOnboarding.mostrarLogin();
        }
    }


    function mostrarOnboarding() {

        if (painelAdmin) {
            painelAdmin.style.display = "none";
        }

        if (loginAdmin) {
            loginAdmin.style.display = "flex";
        }

        if (window.adminOnboarding?.mostrarOnboarding) {
            window.adminOnboarding.mostrarOnboarding();
        }
    }


    function mostrarLogin() {

        usuarioAtual = null;

        if (painelAdmin) {
            painelAdmin.style.display = "none";
        }

        if (loginAdmin) {
            loginAdmin.style.display = "flex";
        }

        mostrarSomenteBlocoLogin();
    }


    async function usuarioPossuiBarbearia(userId) {

        const {
            data,
            error
        } =
            await supabaseV2
                .from("usuarios_barbearias")
                .select(`
                    id,
                    barbearia_id,
                    papel,
                    ativo
                `)
                .eq("user_id", userId)
                .eq("ativo", true)
                .limit(1)
                .maybeSingle();

        if (error) {
            throw error;
        }

        return Boolean(data?.barbearia_id);
    }


    function obterBarbeariaDoContexto() {

        const contexto =
            window.contextoSaaS?.obter?.() || null;

        if (!contexto) {
            return null;
        }

        return (
            contexto.barbearia ||
            contexto.barbershop ||
            contexto
        );
    }


    function obterPapelAtual() {

        return (
            window.contextoSaaS?.obterPapel?.() ||
            window.contextoSaaS?.obter?.()?.papel ||
            null
        );
    }


    function paginaPermitida(nomePagina) {

        const papel = obterPapelAtual();

        if (papel !== "profissional") {
            return true;
        }

        return [
            "agenda",
            "clientes",
            "meu-desempenho"
        ].includes(nomePagina);
    }


    function aplicarInterfacePorPapel() {

        const papel = obterPapelAtual();
        const profissional = papel === "profissional";

        itensMenu.forEach(function (item) {
            const pagina = item.dataset.pagina;

            if (!pagina) return;

            item.style.display =
                profissional && !paginaPermitida(pagina)
                    ? "none"
                    : "";
        });

        paginas.forEach(function (pagina) {
            const nomePagina =
                pagina.id?.replace("pagina-", "") || "";

            if (
                profissional &&
                nomePagina &&
                !paginaPermitida(nomePagina)
            ) {
                pagina.classList.remove("ativa");
                pagina.style.display = "none";
            }
        });

    }


    function aplicarIdentidadeBarbearia() {

        const barbearia =
            obterBarbeariaDoContexto();

        const nome =
            barbearia?.nome ||
            "Barbearia";

        const titulo =
            document.querySelector(
                "#titulo-admin"
            );

        const profissional =
            obterPapelAtual() === "profissional";

        const nomePainel = profissional
            ? "Painel do Profissional"
            : "Painel Administrativo";

        if (titulo) {
            titulo.textContent =
                `${nomePainel} | ${nome}`;
        }

        document.title =
            `${nomePainel} | ${nome}`;

        const tenantHeader = document.querySelector("#easygend-header-tenant");
        const papelHeader = document.querySelector("#easygend-header-papel");
        const avatarHeader = document.querySelector("#easygend-header-avatar");

        if (tenantHeader) tenantHeader.textContent = nome;
        if (papelHeader) {
            papelHeader.textContent = profissional ? "Profissional" : "Administrador";
        }
        if (avatarHeader) {
            const iniciaisHeader = String(nome || "EasyGend")
                .trim()
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map(function (parte) {
                    return parte.charAt(0).toUpperCase();
                })
                .join("");

            avatarHeader.textContent = iniciaisHeader || "EG";
        }

    }


    // =====================================================
    // RODAPÉ SAAS — PLANO REAL + VERSÃO
    // =====================================================

    const EASYGEND_VERSAO = "1.0.0";

    function atualizarVersao() {
        const versao = document.getElementById("easygend-sidebar-versao");
        if (versao) versao.textContent = `Versão ${EASYGEND_VERSAO}`;
    }

    // =====================================================
    // MOSTRAR PAINEL
    // =====================================================

    async function mostrarPainel(session) {

        usuarioAtual =
            session?.user || null;

        if (!usuarioAtual) {
            mostrarLogin();
            return false;
        }

        try {

            await window.contextoSaaS.carregar();

        } catch (erro) {

            console.error(
                "Erro ao carregar contexto da barbearia:",
                erro
            );

            if (painelAdmin) {
                painelAdmin.style.display = "none";
            }

            if (loginAdmin) {
                loginAdmin.style.display = "flex";
            }

            mostrarMensagemLogin(
                "NÃ£o foi possÃ­vel carregar os dados da barbearia. Tente novamente.",
                "erro"
            );

            return false;
        }

        aplicarIdentidadeBarbearia();
        aplicarInterfacePorPapel();

        atualizarVersao();
        const painelInicial = document.querySelector("#pagina-visao-geral");
        if (painelInicial && obterPapelAtual() === "admin" && !document.getElementById("eg67-conta")) {
            const seguranca = document.createElement("button");
            seguranca.id = "eg67-conta";
            seguranca.type = "button";
            seguranca.style.cssText = "padding:10px 14px;border-radius:10px;border:1px solid #8794b7;color:inherit;background:transparent;cursor:pointer;font-weight:600;margin:14px 0";
            seguranca.textContent = "Segurança da conta";
            seguranca.onclick = () => egSeguranca.abrir(session.user.id, true);
            painelInicial.append(seguranca);
        }

        if (window.permissoesSaaS?.carregar) {
            await window.permissoesSaaS.carregar(true);
        }

        if (loginAdmin) {
            loginAdmin.style.display = "none";
        }

        if (painelAdmin) {
            painelAdmin.style.display = "grid";
        }

        return true;
    }


    // =====================================================
    // NAVEGA\u00c7\u00c3O
    // =====================================================

    function abrirPagina(nomePagina) {

        if (!paginaPermitida(nomePagina)) {
            console.warn(
                `Acesso nÃ£o permitido para o papel atual: ${nomePagina}`
            );

            nomePagina = "agenda";
        }

        paginas.forEach(function (pagina) {

            pagina.classList.remove("ativa");
            pagina.style.display = "none";
        });


        itensMenu.forEach(function (item) {

            item.classList.remove("ativo");
        });


        const paginaSelecionada =
            document.querySelector(
                `#pagina-${nomePagina}`
            );

        const menuSelecionado =
            document.querySelector(
                `.admin-menu-item[data-pagina="${nomePagina}"]`
            );


        if (!paginaSelecionada) {

            console.warn(
                `P\u00e1gina administrativa n\u00e3o encontrada: ${nomePagina}`
            );

            return;
        }


        paginaSelecionada.style.display =
            "block";

        paginaSelecionada.classList.add(
            "ativa"
        );


        if (menuSelecionado) {
            menuSelecionado.classList.add(
                "ativo"
            );
        }


        document.dispatchEvent(
            new CustomEvent(
                "admin:pagina-aberta",
                {
                    detail: {
                        pagina: nomePagina
                    }
                }
            )
        );
    }


    // =====================================================
    // ENTRADA DE USU\u00c1RIO AUTENTICADO
    // =====================================================

    async function processarUsuarioAutenticado(
        session,
        emitirEvento = true
    ) {

        if (!session?.user) {
            mostrarLogin();
            return false;
        }

        session = await egSeguranca.abrir(session.user.id);
        if (!session) return false;
        if (window.eg67Recuperacao) {
            window.dispatchEvent(new Event("eg67:recuperar"));
            return false;
        }
        usuarioAtual = session.user;

        let possuiBarbearia = false;

        try {

            possuiBarbearia =
                await usuarioPossuiBarbearia(
                    session.user.id
                );

        } catch (erro) {

            console.error(
                "Erro ao verificar v\u00ednculo da barbearia:",
                erro
            );

            mostrarLogin();

            mostrarMensagemLogin(
                "N\u00e3o foi poss\u00edvel verificar sua barbearia.",
                "erro"
            );

            return false;
        }


        // Usu\u00e1rio j\u00e1 criou a conta, mas ainda n\u00e3o concluiu
        // a configura\u00e7\u00e3o inicial da barbearia.
        if (!possuiBarbearia) {

            if (window.contextoSaaS?.limpar) {
                window.contextoSaaS.limpar();
            }

            mostrarOnboarding();

            return false;
        }


        const painelCarregado =
            await mostrarPainel(session);

        if (!painelCarregado) {
            return false;
        }


        abrirPagina(
            obterPapelAtual() === "profissional"
                ? "agenda"
                : "visao-geral"
        );


        if (emitirEvento) {

            document.dispatchEvent(
                new CustomEvent(
                    "admin:autenticado",
                    {
                        detail: {
                            session: session,
                            contexto:
                                window.contextoSaaS?.obter?.() ||
                                null
                        }
                    }
                )
            );
        }

        return true;
    }


    // =====================================================
    // CLIQUES DO MENU
    // =====================================================

    itensMenu.forEach(function (item) {

        item.addEventListener(
            "click",
            function () {

                const pagina =
                    item.dataset.pagina;

                if (!pagina) {
                    return;
                }

                abrirPagina(pagina);
            }
        );
    });


    atalhosPagina.forEach(function (botao) {

        botao.addEventListener(
            "click",
            function () {

                const pagina =
                    botao.dataset.atalhoPagina;

                if (!pagina) {
                    return;
                }

                abrirPagina(pagina);
            }
        );
    });


    // =====================================================
    // BUSCA GLOBAL DO SISTEMA — DADOS REAIS + NAVEGAÇÃO
    // =====================================================

    function configurarBuscaGlobal() {
        const campoBusca =
            document.querySelector(".easygend-busca-global input");

        const caixaBusca =
            document.querySelector(".easygend-busca-global");

        if (!campoBusca || !caixaBusca) {
            return;
        }

        const paginasBusca = [
            { pagina: "visao-geral", titulo: "Início", termos: ["inicio", "visao geral", "painel", "dashboard"] },
            { pagina: "agenda", titulo: "Agendamentos", termos: ["agendamentos", "agenda", "horarios", "atendimentos"] },
            { pagina: "clientes", titulo: "Clientes", termos: ["clientes", "cliente", "cadastros"] },
            { pagina: "profissionais", titulo: "Profissionais", termos: ["profissionais", "profissional", "equipe"] },
            { pagina: "servicos", titulo: "Serviços", termos: ["servicos", "servico", "catalogo"] },
            { pagina: "produtos", titulo: "Produtos", termos: ["produtos", "produto", "estoque", "cadastro de produtos"] },
            { pagina: "financeiro", titulo: "Financeiro", termos: ["financeiro", "faturamento", "comandas", "comissoes", "metas", "fechamentos"] },
            { pagina: "expediente", titulo: "Expediente", termos: ["expediente", "horario", "horarios", "funcionamento"] },
            { pagina: "oportunidades", titulo: "Oportunidades", termos: ["oportunidades", "oportunidade"] },
            { pagina: "planos", titulo: "Planos", termos: ["planos", "plano", "assinatura"] }
        ];

        let sequenciaBusca = 0;
        let timerBusca = null;
        let resultadosAtuais = [];
        let indiceAtivo = -1;

        function normalizar(texto) {
            return String(texto || "")
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .toLowerCase()
                .trim();
        }

        function formatarDinheiro(valor) {
            return Number(valor || 0).toLocaleString(
                "pt-BR",
                {
                    style: "currency",
                    currency: "BRL"
                }
            );
        }

        function removerResultados() {
            document
                .querySelector("#easygend-busca-resultados")
                ?.remove();

            resultadosAtuais = [];
            indiceAtivo = -1;
        }

        function obterBarbeariaIdBusca() {
            return (
                window.contextoSaaS?.obterBarbeariaId?.() ||
                obterBarbeariaDoContexto()?.id ||
                null
            );
        }

        function paginasLocais(termo) {
            const termoNormalizado = normalizar(termo);

            return paginasBusca
                .filter(function (item) {
                    if (!paginaPermitida(item.pagina)) {
                        return false;
                    }

                    const menu = document.querySelector(
                        `.admin-menu-item[data-pagina="${item.pagina}"]`
                    );

                    if (
                        menu &&
                        getComputedStyle(menu).display === "none"
                    ) {
                        return false;
                    }

                    return [item.titulo]
                        .concat(item.termos)
                        .some(function (texto) {
                            return normalizar(texto)
                                .includes(termoNormalizado);
                        });
                })
                .map(function (item) {
                    return {
                        tipo: "pagina",
                        pagina: item.pagina,
                        titulo: item.titulo,
                        subtitulo: "Área do sistema",
                        id: item.pagina
                    };
                });
        }

        async function buscarServicos(termo, barbeariaId) {
            if (!paginaPermitida("servicos")) {
                return [];
            }

            const { data, error } =
                await supabaseV2
                    .from("servicos_v2")
                    .select(
                        "id, nome, preco, duracao_minutos, categoria, ativo"
                    )
                    .eq("barbearia_id", barbeariaId)
                    .ilike("nome", `%${termo}%`)
                    .order("nome", { ascending: true })
                    .limit(6);

            if (error) {
                console.error(
                    "Erro na busca global de serviços:",
                    error
                );
                return [];
            }

            return (data || []).map(function (servico) {
                const detalhes = [];

                if (servico.categoria) {
                    detalhes.push(servico.categoria);
                }

                detalhes.push(
                    formatarDinheiro(servico.preco)
                );

                if (servico.duracao_minutos) {
                    detalhes.push(
                        `${servico.duracao_minutos} min`
                    );
                }

                if (servico.ativo === false) {
                    detalhes.push("Inativo");
                }

                return {
                    tipo: "servico",
                    pagina: "servicos",
                    titulo: servico.nome || "Serviço",
                    subtitulo: `Serviço · ${detalhes.join(" · ")}`,
                    id: servico.id
                };
            });
        }

        async function buscarClientes(termo, barbeariaId) {
            if (!paginaPermitida("clientes")) {
                return [];
            }

            const termoSeguro =
                String(termo || "")
                    .replace(/[%_,()]/g, " ")
                    .trim();

            if (!termoSeguro) {
                return [];
            }

            const { data, error } =
                await supabaseV2
                    .from("clientes_v2")
                    .select("id, nome, whatsapp")
                    .eq("barbearia_id", barbeariaId)
                    .or(
                        `nome.ilike.%${termoSeguro}%,whatsapp.ilike.%${termoSeguro}%`
                    )
                    .order("nome", { ascending: true })
                    .limit(6);

            if (error) {
                console.error(
                    "Erro na busca global de clientes:",
                    error
                );
                return [];
            }

            return (data || []).map(function (cliente) {
                return {
                    tipo: "cliente",
                    pagina: "clientes",
                    titulo: cliente.nome || "Cliente",
                    subtitulo: cliente.whatsapp
                        ? `Cliente · ${cliente.whatsapp}`
                        : "Cliente",
                    id: cliente.id
                };
            });
        }

        async function buscarProfissionais(termo, barbeariaId) {
            if (!paginaPermitida("profissionais")) {
                return [];
            }

            const { data, error } =
                await supabaseV2
                    .from("profissionais")
                    .select("id, nome, ativo")
                    .eq("barbearia_id", barbeariaId)
                    .ilike("nome", `%${termo}%`)
                    .order("nome", { ascending: true })
                    .limit(6);

            if (error) {
                console.error(
                    "Erro na busca global de profissionais:",
                    error
                );
                return [];
            }

            return (data || []).map(function (profissional) {
                return {
                    tipo: "profissional",
                    pagina: "profissionais",
                    titulo: profissional.nome || "Profissional",
                    subtitulo:
                        profissional.ativo === false
                            ? "Profissional · Inativo"
                            : "Profissional",
                    id: profissional.id
                };
            });
        }

        async function buscarDados(termo) {
            const barbeariaId =
                obterBarbeariaIdBusca();

            if (
                !barbeariaId ||
                typeof supabaseV2 === "undefined" ||
                !supabaseV2
            ) {
                return paginasLocais(termo);
            }

            const paginas =
                paginasLocais(termo);

            const [
                servicos,
                clientes,
                profissionais
            ] = await Promise.all([
                buscarServicos(termo, barbeariaId),
                buscarClientes(termo, barbeariaId),
                buscarProfissionais(termo, barbeariaId)
            ]);

            return [
                ...servicos,
                ...clientes,
                ...profissionais,
                ...paginas
            ];
        }

        function criarLinhaResultado(item, indice) {
            const botao =
                document.createElement("button");

            botao.type = "button";
            botao.className =
                "easygend-busca-resultado-item";
            botao.dataset.indiceBusca =
                String(indice);
            botao.setAttribute("role", "option");

            Object.assign(botao.style, {
                width: "100%",
                display: "grid",
                gridTemplateColumns: "34px minmax(0,1fr)",
                gap: "10px",
                alignItems: "center",
                padding: "9px 10px",
                border: "0",
                borderRadius: "9px",
                background: "transparent",
                color: "#dbe5f7",
                font: "inherit",
                textAlign: "left",
                cursor: "pointer"
            });

            const icone =
                document.createElement("span");

            icone.textContent =
                item.tipo === "servico"
                    ? "S"
                    : item.tipo === "cliente"
                        ? "C"
                        : item.tipo === "profissional"
                            ? "P"
                            : "↗";

            Object.assign(icone.style, {
                width: "30px",
                height: "30px",
                display: "grid",
                placeItems: "center",
                borderRadius: "8px",
                background:
                    "linear-gradient(135deg,rgba(60,112,255,.22),rgba(126,69,255,.20))",
                color: "#9fb5ff",
                fontSize: "11px",
                fontWeight: "900"
            });

            const texto =
                document.createElement("span");

            texto.style.minWidth = "0";

            const titulo =
                document.createElement("strong");

            titulo.textContent = item.titulo;

            Object.assign(titulo.style, {
                display: "block",
                overflow: "hidden",
                color: "#e8eefb",
                fontSize: "12px",
                lineHeight: "1.25",
                fontWeight: "800",
                whiteSpace: "nowrap",
                textOverflow: "ellipsis"
            });

            const subtitulo =
                document.createElement("small");

            subtitulo.textContent =
                item.subtitulo || "";

            Object.assign(subtitulo.style, {
                display: "block",
                marginTop: "2px",
                overflow: "hidden",
                color: "#7887a5",
                fontSize: "10px",
                lineHeight: "1.25",
                whiteSpace: "nowrap",
                textOverflow: "ellipsis"
            });

            texto.appendChild(titulo);
            texto.appendChild(subtitulo);
            botao.appendChild(icone);
            botao.appendChild(texto);

            botao.addEventListener(
                "mouseenter",
                function () {
                    indiceAtivo = indice;
                    atualizarSelecaoVisual();
                }
            );

            botao.addEventListener(
                "click",
                function () {
                    abrirResultado(item);
                }
            );

            return botao;
        }

        function atualizarSelecaoVisual() {
            document
                .querySelectorAll(
                    "#easygend-busca-resultados .easygend-busca-resultado-item"
                )
                .forEach(function (botao, indice) {
                    botao.style.background =
                        indice === indiceAtivo
                            ? "rgba(76,91,255,.13)"
                            : "transparent";
                });
        }

        function renderizarResultados(
            resultados,
            carregando = false
        ) {
            removerResultados();

            const lista =
                document.createElement("div");

            lista.id =
                "easygend-busca-resultados";

            lista.setAttribute(
                "role",
                "listbox"
            );

            Object.assign(lista.style, {
                position: "absolute",
                top: "calc(100% + 8px)",
                left: "0",
                right: "0",
                zIndex: "99999",
                maxHeight: "420px",
                overflowY: "auto",
                padding: "7px",
                border:
                    "1px solid rgba(92,112,180,.24)",
                borderRadius: "12px",
                background: "#0b1220",
                boxShadow:
                    "0 18px 45px rgba(0,0,0,.38)"
            });

            if (carregando) {
                const status =
                    document.createElement("div");

                status.textContent =
                    "Buscando no EasyGend...";

                Object.assign(status.style, {
                    padding: "11px 12px",
                    color: "#7f8da8",
                    fontSize: "12px"
                });

                lista.appendChild(status);
            } else if (!resultados.length) {
                const vazio =
                    document.createElement("div");

                vazio.textContent =
                    "Nenhum resultado encontrado";

                Object.assign(vazio.style, {
                    padding: "11px 12px",
                    color: "#7f8da8",
                    fontSize: "12px"
                });

                lista.appendChild(vazio);
            } else {
                resultadosAtuais =
                    resultados.slice(0, 16);

                indiceAtivo =
                    resultadosAtuais.length
                        ? 0
                        : -1;

                resultadosAtuais.forEach(
                    function (item, indice) {
                        lista.appendChild(
                            criarLinhaResultado(
                                item,
                                indice
                            )
                        );
                    }
                );
            }

            caixaBusca.style.position =
                "relative";

            caixaBusca.appendChild(lista);

            atualizarSelecaoVisual();
        }

        function abrirResultado(item) {
            if (
                !item ||
                !paginaPermitida(item.pagina)
            ) {
                return;
            }

            abrirPagina(item.pagina);

            document.dispatchEvent(
                new CustomEvent(
                    "admin:busca-global-selecionada",
                    {
                        detail: {
                            tipo: item.tipo,
                            pagina: item.pagina,
                            id: item.id || null,
                            titulo: item.titulo || ""
                        }
                    }
                )
            );

            campoBusca.value = "";
            removerResultados();
            campoBusca.blur();
        }

        window.addEventListener("permissoes:atualizadas", e => {
            if (!e.detail?.acesso_bloqueado) return;
            clearTimeout(timerBusca);
            sequenciaBusca++;
            removerResultados();
        });

        async function executarBusca() {
            if (document.body.classList.contains("assinatura-expirada")) return;
            const termo =
                campoBusca.value.trim();

            const minhaSequencia =
                ++sequenciaBusca;

            if (!termo) {
                removerResultados();
                return;
            }

            renderizarResultados([], true);

            try {
                const resultados =
                    await buscarDados(termo);

                if (
                    minhaSequencia !==
                    sequenciaBusca
                ) {
                    return;
                }

                renderizarResultados(
                    resultados
                );
            } catch (erro) {
                console.error(
                    "Erro inesperado na busca global:",
                    erro
                );

                if (
                    minhaSequencia ===
                    sequenciaBusca
                ) {
                    renderizarResultados(
                        paginasLocais(termo)
                    );
                }
            }
        }

        campoBusca.addEventListener(
            "input",
            function () {
                clearTimeout(timerBusca);

                if (!campoBusca.value.trim()) {
                    ++sequenciaBusca;
                    removerResultados();
                    return;
                }

                timerBusca = setTimeout(
                    executarBusca,
                    250
                );
            }
        );

        campoBusca.addEventListener(
            "keydown",
            function (event) {
                if (event.key === "Escape") {
                    ++sequenciaBusca;
                    campoBusca.value = "";
                    removerResultados();
                    campoBusca.blur();
                    return;
                }

                if (
                    event.key === "ArrowDown" &&
                    resultadosAtuais.length
                ) {
                    event.preventDefault();

                    indiceAtivo =
                        Math.min(
                            indiceAtivo + 1,
                            resultadosAtuais.length - 1
                        );

                    atualizarSelecaoVisual();
                    return;
                }

                if (
                    event.key === "ArrowUp" &&
                    resultadosAtuais.length
                ) {
                    event.preventDefault();

                    indiceAtivo =
                        Math.max(
                            indiceAtivo - 1,
                            0
                        );

                    atualizarSelecaoVisual();
                    return;
                }

                if (
                    event.key === "Enter" &&
                    resultadosAtuais.length
                ) {
                    event.preventDefault();

                    abrirResultado(
                        resultadosAtuais[
                            indiceAtivo >= 0
                                ? indiceAtivo
                                : 0
                        ]
                    );
                }
            }
        );

        document.addEventListener(
            "click",
            function (event) {
                if (
                    !caixaBusca.contains(
                        event.target
                    )
                ) {
                    removerResultados();
                }
            }
        );

        document.addEventListener(
            "keydown",
            function (event) {
                const tecla =
                    event.key.toLowerCase();

                if (
                    (event.metaKey ||
                        event.ctrlKey) &&
                    tecla === "k"
                ) {
                    event.preventDefault();
                    campoBusca.focus();
                    campoBusca.select();
                }
            }
        );
    }

    configurarBuscaGlobal();


    // =====================================================
    // NOTIFICAÇÕES — DADOS REAIS DO ESTABELECIMENTO
    // =====================================================

    function configurarNotificacoesGlobais() {
        const botao =
            document.querySelector(".easygend-notificacao");

        if (!botao) {
            return;
        }

        let painel = null;
        let carregando = false;

        botao.style.position = "relative";

        function obterBarbeariaIdNotificacao() {
            return (
                window.contextoSaaS?.obterBarbeariaId?.() ||
                obterBarbeariaDoContexto()?.id ||
                null
            );
        }

        function escaparHtml(valor) {
            return String(valor ?? "")
                .replaceAll("&", "&amp;")
                .replaceAll("<", "&lt;")
                .replaceAll(">", "&gt;")
                .replaceAll('"', "&quot;")
                .replaceAll("'", "&#039;");
        }

        function formatarDataHora(valor) {
            if (!valor) {
                return "";
            }

            const data = new Date(valor);

            if (Number.isNaN(data.getTime())) {
                return "";
            }

            return new Intl.DateTimeFormat(
                "pt-BR",
                {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit"
                }
            ).format(data);
        }

        function formatarDinheiro(valor) {
            return Number(valor || 0).toLocaleString(
                "pt-BR",
                {
                    style: "currency",
                    currency: "BRL"
                }
            );
        }

        function atualizarBadge(total) {
            let badge =
                botao.querySelector(
                    ".easygend-notificacao-badge"
                );

            if (!total) {
                badge?.remove();
                return;
            }

            if (!badge) {
                badge =
                    document.createElement("span");

                badge.className =
                    "easygend-notificacao-badge";

                Object.assign(badge.style, {
                    position: "absolute",
                    top: "-4px",
                    right: "-5px",
                    minWidth: "17px",
                    height: "17px",
                    padding: "0 4px",
                    display: "grid",
                    placeItems: "center",
                    border: "2px solid #080d17",
                    borderRadius: "999px",
                    background:
                        "linear-gradient(135deg,#4f7cff,#7c4dff)",
                    color: "#fff",
                    fontSize: "9px",
                    lineHeight: "1",
                    fontWeight: "900",
                    boxSizing: "border-box"
                });

                botao.appendChild(badge);
            }

            badge.textContent =
                total > 99
                    ? "99+"
                    : String(total);
        }

        function fecharPainel() {
            painel?.remove();
            painel = null;
        }

        function criarPainel() {
            fecharPainel();

            painel =
                document.createElement("div");

            painel.id =
                "easygend-painel-notificacoes";

            Object.assign(painel.style, {
                position: "fixed",
                zIndex: "10040",
                width: "min(390px, calc(100vw - 28px))",
                maxHeight: "min(560px, calc(100vh - 100px))",
                overflow: "hidden",
                border:
                    "1px solid rgba(92,112,180,.24)",
                borderRadius: "15px",
                background: "#0b1220",
                boxShadow:
                    "0 22px 60px rgba(0,0,0,.46)"
            });

            document.body.appendChild(painel);
            posicionarPainel();

            return painel;
        }

        function posicionarPainel() {
            if (!painel) {
                return;
            }

            const rect =
                botao.getBoundingClientRect();

            const largura =
                Math.min(
                    390,
                    window.innerWidth - 28
                );

            const esquerda =
                Math.max(
                    14,
                    Math.min(
                        window.innerWidth -
                            largura -
                            14,
                        rect.right - largura
                    )
                );

            painel.style.width =
                `${largura}px`;

            painel.style.left =
                `${esquerda}px`;

            painel.style.top =
                `${Math.min(
                    rect.bottom + 10,
                    window.innerHeight - 80
                )}px`;
        }

        async function buscarAgendamentosProximos(
            barbeariaId
        ) {
            if (!paginaPermitida("agenda")) {
                return [];
            }

            const agora =
                new Date();

            const limite =
                new Date(
                    agora.getTime() +
                    24 * 60 * 60 * 1000
                );

            const { data, error } =
                await supabaseV2
                    .from("agendamentos_v2")
                    .select(
                        "id, cliente_id, profissional_id, inicio, fim, status, confirmacao_status, valor_total"
                    )
                    .eq(
                        "barbearia_id",
                        barbeariaId
                    )
                    .gte(
                        "inicio",
                        agora.toISOString()
                    )
                    .lte(
                        "inicio",
                        limite.toISOString()
                    )
                    .order(
                        "inicio",
                        { ascending: true }
                    )
                    .limit(20);

            if (error) {
                console.error(
                    "Erro ao buscar notificações de agendamentos:",
                    error
                );
                return [];
            }

            return (data || []).filter(
                function (item) {
                    const status =
                        String(
                            item.status || ""
                        ).toLowerCase();

                    return ![
                        "cancelado",
                        "cancelada",
                        "concluido",
                        "concluído",
                        "finalizado",
                        "finalizada"
                    ].includes(status);
                }
            );
        }

        async function buscarClientesPorIds(
            barbeariaId,
            ids
        ) {
            const unicos =
                [...new Set(ids.filter(Boolean))];

            if (!unicos.length) {
                return {};
            }

            const { data, error } =
                await supabaseV2
                    .from("clientes_v2")
                    .select(
                        "id, nome, whatsapp"
                    )
                    .eq(
                        "barbearia_id",
                        barbeariaId
                    )
                    .in(
                        "id",
                        unicos
                    );

            if (error) {
                console.error(
                    "Erro ao buscar clientes das notificações:",
                    error
                );
                return {};
            }

            return Object.fromEntries(
                (data || []).map(
                    function (cliente) {
                        return [
                            cliente.id,
                            cliente
                        ];
                    }
                )
            );
        }

        async function buscarProfissionaisPorIds(
            barbeariaId,
            ids
        ) {
            const unicos =
                [...new Set(ids.filter(Boolean))];

            if (!unicos.length) {
                return {};
            }

            const { data, error } =
                await supabaseV2
                    .from("profissionais")
                    .select("id, nome")
                    .eq(
                        "barbearia_id",
                        barbeariaId
                    )
                    .in(
                        "id",
                        unicos
                    );

            if (error) {
                console.error(
                    "Erro ao buscar profissionais das notificações:",
                    error
                );
                return {};
            }

            return Object.fromEntries(
                (data || []).map(
                    function (profissional) {
                        return [
                            profissional.id,
                            profissional
                        ];
                    }
                )
            );
        }

        async function buscarComandasPendentes(
            barbeariaId
        ) {
            if (
                !paginaPermitida("financeiro")
            ) {
                return [];
            }

            const { data, error } =
                await supabaseV2.rpc(
                    "listar_comandas_financeiro",
                    {
                        p_barbearia_id:
                            barbeariaId,
                        p_status: "pendente",
                        p_limite: 8,
                        p_offset: 0
                    }
                );

            if (error) {
                console.error(
                    "Erro ao buscar comandas pendentes para notificações:",
                    error
                );
                return [];
            }

            return data || [];
        }

        async function carregarNotificacoes() {
            const barbeariaId =
                obterBarbeariaIdNotificacao();

            if (
                !barbeariaId ||
                typeof supabaseV2 ===
                    "undefined" ||
                !supabaseV2
            ) {
                return [];
            }

            const [
                agendamentos,
                comandas
            ] = await Promise.all([
                buscarAgendamentosProximos(
                    barbeariaId
                ),
                buscarComandasPendentes(
                    barbeariaId
                )
            ]);

            const [
                clientes,
                profissionais
            ] = await Promise.all([
                buscarClientesPorIds(
                    barbeariaId,
                    agendamentos.map(
                        item =>
                            item.cliente_id
                    )
                ),
                buscarProfissionaisPorIds(
                    barbeariaId,
                    agendamentos.map(
                        item =>
                            item.profissional_id
                    )
                )
            ]);

            const itensAgenda =
                agendamentos.map(
                    function (item) {
                        const cliente =
                            clientes[
                                item.cliente_id
                            ];

                        const profissional =
                            profissionais[
                                item.profissional_id
                            ];

                        const confirmacao =
                            String(
                                item.confirmacao_status ||
                                ""
                            ).toLowerCase();

                        const precisaConfirmacao =
                            confirmacao &&
                            ![
                                "confirmado",
                                "confirmada"
                            ].includes(
                                confirmacao
                            );

                        return {
                            tipo: "agenda",
                            pagina: "agenda",
                            id: item.id,
                            titulo:
                                cliente?.nome ||
                                "Agendamento",
                            descricao:
                                `${
                                    formatarDataHora(
                                        item.inicio
                                    )
                                }${
                                    profissional?.nome
                                        ? ` · ${profissional.nome}`
                                        : ""
                                }${
                                    precisaConfirmacao
                                        ? " · confirmação pendente"
                                        : ""
                                }`,
                            prioridade:
                                precisaConfirmacao
                                    ? 1
                                    : 2
                        };
                    }
                );

            const itensFinanceiro =
                comandas.map(
                    function (item) {
                        const nome =
                            item.cliente_nome ||
                            item.nome_cliente ||
                            "Cliente";

                        const pendente =
                            Number(
                                item.valor_pendente ||
                                item.pendente ||
                                0
                            );

                        return {
                            tipo: "financeiro",
                            pagina: "financeiro",
                            id: item.id ||
                                item.comanda_id,
                            titulo:
                                `Pagamento pendente · ${nome}`,
                            descricao:
                                pendente > 0
                                    ? `${formatarDinheiro(
                                        pendente
                                    )} a receber`
                                    : "Comanda pendente",
                            prioridade: 0
                        };
                    }
                );

            return [
                ...itensFinanceiro,
                ...itensAgenda
            ]
                .sort(
                    (a, b) =>
                        a.prioridade -
                        b.prioridade
                )
                .slice(0, 20);
        }

        function renderizarPainel(
            itens,
            erro = false
        ) {
            if (!painel) {
                return;
            }

            const total =
                itens.length;

            atualizarBadge(total);

            painel.innerHTML = `
                <div style="
                    display:flex;
                    align-items:center;
                    justify-content:space-between;
                    gap:12px;
                    padding:15px 16px 12px;
                    border-bottom:1px solid rgba(120,140,190,.12);
                ">
                    <div>
                        <strong style="
                            display:block;
                            color:#edf3ff;
                            font-size:14px;
                        ">
                            Notificações
                        </strong>
                        <span style="
                            display:block;
                            margin-top:2px;
                            color:#7483a0;
                            font-size:10px;
                        ">
                            Dados atuais do EasyGend
                        </span>
                    </div>

                    <button
                        type="button"
                        id="easygend-atualizar-notificacoes"
                        style="
                            border:0;
                            border-radius:8px;
                            padding:7px 9px;
                            background:rgba(76,91,255,.12);
                            color:#9eb1ff;
                            font:inherit;
                            font-size:10px;
                            font-weight:800;
                            cursor:pointer;
                        "
                    >
                        Atualizar
                    </button>
                </div>

                <div style="
                    max-height:440px;
                    overflow-y:auto;
                    padding:7px;
                ">
                    ${
                        erro
                            ? `
                                <div style="
                                    padding:18px 12px;
                                    color:#8996ad;
                                    font-size:12px;
                                    text-align:center;
                                ">
                                    Não foi possível carregar as notificações.
                                </div>
                            `
                            : total
                                ? itens.map(
                                    function (item) {
                                        const cor =
                                            item.tipo === "financeiro"
                                                ? "#f5b94c"
                                                : "#7398ff";

                                        return `
                                            <button
                                                type="button"
                                                class="easygend-notificacao-item"
                                                data-pagina="${escaparHtml(item.pagina)}"
                                                data-id="${escaparHtml(item.id || "")}"
                                                style="
                                                    width:100%;
                                                    display:grid;
                                                    grid-template-columns:10px minmax(0,1fr);
                                                    gap:10px;
                                                    align-items:start;
                                                    padding:11px 10px;
                                                    border:0;
                                                    border-radius:10px;
                                                    background:transparent;
                                                    color:inherit;
                                                    text-align:left;
                                                    cursor:pointer;
                                                "
                                            >
                                                <span style="
                                                    width:8px;
                                                    height:8px;
                                                    margin-top:5px;
                                                    border-radius:50%;
                                                    background:${cor};
                                                    box-shadow:0 0 12px ${cor};
                                                "></span>

                                                <span style="min-width:0">
                                                    <strong style="
                                                        display:block;
                                                        overflow:hidden;
                                                        color:#e7eefc;
                                                        font-size:11px;
                                                        line-height:1.35;
                                                        white-space:nowrap;
                                                        text-overflow:ellipsis;
                                                    ">
                                                        ${escaparHtml(item.titulo)}
                                                    </strong>

                                                    <small style="
                                                        display:block;
                                                        margin-top:3px;
                                                        color:#7786a2;
                                                        font-size:10px;
                                                        line-height:1.35;
                                                    ">
                                                        ${escaparHtml(item.descricao)}
                                                    </small>
                                                </span>
                                            </button>
                                        `;
                                    }
                                ).join("")
                                : `
                                    <div style="
                                        padding:24px 12px;
                                        color:#8996ad;
                                        font-size:12px;
                                        text-align:center;
                                    ">
                                        Tudo certo por aqui. Nenhuma pendência próxima.
                                    </div>
                                `
                    }
                </div>
            `;

            painel
                .querySelector(
                    "#easygend-atualizar-notificacoes"
                )
                ?.addEventListener(
                    "click",
                    function (event) {
                        event.stopPropagation();
                        abrirECarregar(true);
                    }
                );

            painel
                .querySelectorAll(
                    ".easygend-notificacao-item"
                )
                .forEach(
                    function (item) {
                        item.addEventListener(
                            "mouseenter",
                            function () {
                                item.style.background =
                                    "rgba(76,91,255,.10)";
                            }
                        );

                        item.addEventListener(
                            "mouseleave",
                            function () {
                                item.style.background =
                                    "transparent";
                            }
                        );

                        item.addEventListener(
                            "click",
                            function () {
                                const pagina =
                                    item.dataset.pagina;

                                if (
                                    pagina &&
                                    paginaPermitida(
                                        pagina
                                    )
                                ) {
                                    abrirPagina(
                                        pagina
                                    );
                                }

                                fecharPainel();
                            }
                        );
                    }
                );
        }

        async function abrirECarregar(
            manterAberto = false
        ) {
            if (
                carregando
            ) {
                return;
            }

            if (
                painel &&
                !manterAberto
            ) {
                fecharPainel();
                return;
            }

            if (!painel) {
                criarPainel();
            }

            painel.innerHTML = `
                <div style="
                    padding:22px 16px;
                    color:#8190aa;
                    font-size:12px;
                    text-align:center;
                ">
                    Carregando notificações...
                </div>
            `;

            carregando = true;

            try {
                const itens =
                    await carregarNotificacoes();

                renderizarPainel(
                    itens
                );
            } catch (erro) {
                console.error(
                    "Erro inesperado ao carregar notificações:",
                    erro
                );

                renderizarPainel(
                    [],
                    true
                );
            } finally {
                carregando = false;
            }
        }

        window.addEventListener("permissoes:atualizadas", e => {
            if (e.detail?.acesso_bloqueado) fecharPainel();
        });

        async function atualizarBadgeInicial() {
            if (document.body.classList.contains("assinatura-expirada")) return;
            try {
                const itens =
                    await carregarNotificacoes();

                atualizarBadge(
                    itens.length
                );
            } catch (erro) {
                console.error(
                    "Erro ao atualizar indicador de notificações:",
                    erro
                );
            }
        }

        botao.addEventListener(
            "click",
            function (event) {
                event.stopPropagation();
                abrirECarregar();
            }
        );

        document.addEventListener(
            "click",
            function (event) {
                if (
                    painel &&
                    !painel.contains(
                        event.target
                    ) &&
                    !botao.contains(
                        event.target
                    )
                ) {
                    fecharPainel();
                }
            }
        );

        window.addEventListener(
            "resize",
            posicionarPainel
        );

        window.addEventListener(
            "scroll",
            posicionarPainel,
            true
        );

        setTimeout(
            atualizarBadgeInicial,
            1200
        );

        setInterval(
            atualizarBadgeInicial,
            5 * 60 * 1000
        );
    }

    configurarNotificacoesGlobais();


    // =====================================================
    // MENU DA CONTA — DADOS REAIS + LOGOUT
    // =====================================================

    function configurarMenuConta() {
        const botaoMenu =
            document.querySelector(".easygend-usuario-menu");

        const areaUsuario =
            document.querySelector(".easygend-usuario-topo");

        const avatar =
            document.querySelector("#easygend-header-avatar");

        if (!botaoMenu || !areaUsuario) {
            return;
        }

        let painelConta = null;

        function escaparHtml(valor) {
            return String(valor ?? "")
                .replaceAll("&", "&amp;")
                .replaceAll("<", "&lt;")
                .replaceAll(">", "&gt;")
                .replaceAll('"', "&quot;")
                .replaceAll("'", "&#039;");
        }

        function fecharMenuConta() {
            painelConta?.remove();
            painelConta = null;

            botaoMenu.setAttribute(
                "aria-expanded",
                "false"
            );

            botaoMenu.style.transform = "";
        }

        function posicionarMenuConta() {
            if (!painelConta) {
                return;
            }

            const rect =
                areaUsuario.getBoundingClientRect();

            const largura =
                Math.min(
                    320,
                    window.innerWidth - 28
                );

            const esquerda =
                Math.max(
                    14,
                    Math.min(
                        window.innerWidth -
                            largura -
                            14,
                        rect.right - largura
                    )
                );

            painelConta.style.width =
                `${largura}px`;

            painelConta.style.left =
                `${esquerda}px`;

            painelConta.style.top =
                `${Math.min(
                    rect.bottom + 10,
                    window.innerHeight - 80
                )}px`;
        }

        function obterDadosConta() {
            const barbearia =
                obterBarbeariaDoContexto();

            const nomeEstabelecimento =
                barbearia?.nome ||
                "Estabelecimento";

            const papel =
                obterPapelAtual();

            const papelFormatado =
                papel === "profissional"
                    ? "Profissional"
                    : "Administrador";

            const email =
                usuarioAtual?.email ||
                "";

            const plano =
                document.querySelector(
                    "#easygend-sidebar-plano"
                )?.textContent?.trim() ||
                "";

            return {
                nomeEstabelecimento,
                papelFormatado,
                email,
                plano
            };
        }

        function abrirMenuConta() {
            if (painelConta) {
                fecharMenuConta();
                return;
            }

            const dados =
                obterDadosConta();

            painelConta =
                document.createElement("div");

            painelConta.id =
                "easygend-menu-conta";

            painelConta.setAttribute(
                "role",
                "menu"
            );

            Object.assign(
                painelConta.style,
                {
                    position: "fixed",
                    zIndex: "10050",
                    overflow: "hidden",
                    border:
                        "1px solid rgba(92,112,180,.24)",
                    borderRadius: "15px",
                    background: "#0b1220",
                    boxShadow:
                        "0 22px 60px rgba(0,0,0,.46)"
                }
            );

            const iniciais =
                avatar?.textContent?.trim() ||
                "EG";

            painelConta.innerHTML = `
                <div style="
                    display:grid;
                    grid-template-columns:42px minmax(0,1fr);
                    gap:11px;
                    align-items:center;
                    padding:15px 15px 13px;
                    border-bottom:1px solid rgba(120,140,190,.12);
                ">
                    <div style="
                        width:42px;
                        height:42px;
                        display:grid;
                        place-items:center;
                        border-radius:12px;
                        background:linear-gradient(135deg,#4776ff,#7b4dff);
                        color:#fff;
                        font-size:12px;
                        font-weight:900;
                        letter-spacing:.02em;
                    ">
                        ${escaparHtml(iniciais)}
                    </div>

                    <div style="min-width:0">
                        <strong style="
                            display:block;
                            overflow:hidden;
                            color:#edf3ff;
                            font-size:12px;
                            line-height:1.3;
                            white-space:nowrap;
                            text-overflow:ellipsis;
                        ">
                            ${escaparHtml(dados.nomeEstabelecimento)}
                        </strong>

                        <span style="
                            display:block;
                            margin-top:2px;
                            color:#8290aa;
                            font-size:10px;
                            line-height:1.3;
                        ">
                            ${escaparHtml(dados.papelFormatado)}
                        </span>
                    </div>
                </div>

                <div style="
                    padding:11px 14px 12px;
                    border-bottom:1px solid rgba(120,140,190,.12);
                ">
                    <span style="
                        display:block;
                        color:#667590;
                        font-size:9px;
                        font-weight:800;
                        letter-spacing:.08em;
                        text-transform:uppercase;
                    ">
                        Conta conectada
                    </span>

                    <strong style="
                        display:block;
                        margin-top:5px;
                        overflow:hidden;
                        color:#cfd9eb;
                        font-size:11px;
                        font-weight:700;
                        white-space:nowrap;
                        text-overflow:ellipsis;
                    ">
                        ${escaparHtml(dados.email || "E-mail não disponível")}
                    </strong>
                </div>

                ${
                    dados.plano
                        ? `
                            <div style="
                                display:flex;
                                align-items:center;
                                justify-content:space-between;
                                gap:12px;
                                padding:10px 14px;
                                border-bottom:1px solid rgba(120,140,190,.12);
                            ">
                                <span style="
                                    color:#7483a0;
                                    font-size:10px;
                                ">
                                    Plano atual
                                </span>

                                <strong style="
                                    overflow:hidden;
                                    color:#9eb1ff;
                                    font-size:10px;
                                    font-weight:800;
                                    white-space:nowrap;
                                    text-overflow:ellipsis;
                                ">
                                    ${escaparHtml(dados.plano)}
                                </strong>
                            </div>
                        `
                        : ""
                }

                <div style="padding:7px">
                    <button
                        type="button"
                        id="easygend-menu-conta-sair"
                        role="menuitem"
                        style="
                            width:100%;
                            display:flex;
                            align-items:center;
                            justify-content:space-between;
                            gap:12px;
                            padding:10px 11px;
                            border:0;
                            border-radius:9px;
                            background:transparent;
                            color:#f29a9a;
                            font:inherit;
                            font-size:11px;
                            font-weight:800;
                            text-align:left;
                            cursor:pointer;
                        "
                    >
                        <span>Sair da conta</span>
                        <span aria-hidden="true">↗</span>
                    </button>
                </div>
            `;

            document.body.appendChild(
                painelConta
            );

            posicionarMenuConta();

            botaoMenu.setAttribute(
                "aria-expanded",
                "true"
            );

            botaoMenu.style.transform =
                "rotate(180deg)";

            const botaoLogout =
                painelConta.querySelector(
                    "#easygend-menu-conta-sair"
                );

            if (botaoLogout && obterPapelAtual()==="admin") {
                const proteger = document.createElement("button");
                proteger.type = "button";
                proteger.setAttribute("role","menuitem");
                proteger.style.cssText = botaoLogout.style.cssText;
                proteger.style.color="#b6caff";
                proteger.textContent="Segurança da conta";
                proteger.onclick=()=>{
                    fecharMenuConta();
                    egSeguranca.abrir(usuarioAtual.id,true);
                };
                botaoLogout.before(proteger);
                posicionarMenuConta();
            }
            botaoLogout?.addEventListener(
                "mouseenter",
                function () {
                    botaoLogout.style.background =
                        "rgba(239,68,68,.10)";
                }
            );

            botaoLogout?.addEventListener(
                "mouseleave",
                function () {
                    botaoLogout.style.background =
                        "transparent";
                }
            );

            botaoLogout?.addEventListener(
                "click",
                async function () {
                    fecharMenuConta();
                    await fazerLogout();
                }
            );
        }

        botaoMenu.setAttribute(
            "aria-haspopup",
            "menu"
        );

        botaoMenu.setAttribute(
            "aria-expanded",
            "false"
        );

        botaoMenu.addEventListener(
            "click",
            function (event) {
                event.stopPropagation();
                abrirMenuConta();
            }
        );

        avatar?.addEventListener(
            "click",
            function (event) {
                event.stopPropagation();
                abrirMenuConta();
            }
        );

        if (avatar) {
            avatar.style.cursor = "pointer";
            avatar.setAttribute(
                "title",
                "Abrir menu da conta"
            );
        }

        document.addEventListener(
            "click",
            function (event) {
                if (
                    painelConta &&
                    !painelConta.contains(
                        event.target
                    ) &&
                    !areaUsuario.contains(
                        event.target
                    )
                ) {
                    fecharMenuConta();
                }
            }
        );

        document.addEventListener(
            "keydown",
            function (event) {
                if (
                    event.key === "Escape" &&
                    painelConta
                ) {
                    fecharMenuConta();
                    botaoMenu.focus();
                }
            }
        );

        window.addEventListener(
            "resize",
            posicionarMenuConta
        );

        window.addEventListener(
            "scroll",
            posicionarMenuConta,
            true
        );

        document.addEventListener(
            "admin:autenticado",
            fecharMenuConta
        );
    }

    configurarMenuConta();


    // =====================================================
    // LOGIN
    // =====================================================

    async function fazerLogin(event) {

        event.preventDefault();


        const email =
            emailAdmin?.value.trim();

        const senha =
            senhaAdmin?.value;


        if (!email || !senha) {

            mostrarMensagemLogin(
                "Preencha o e-mail e a senha.",
                "erro"
            );

            return;
        }


        if (botaoLogin) {
            botaoLogin.disabled = true;
            botaoLogin.textContent =
                "Entrando...";
        }

        mostrarMensagemLogin();


        try {

            const {
                data,
                error
            } =
                await supabaseV2.auth
                    .signInWithPassword({
                        email: email,
                        password: senha
                    });


            if (error) {

                console.error(
                    "Erro no login:",
                    error
                );

                mostrarMensagemLogin(
                    "E-mail ou senha inv\u00e1lidos.",
                    "erro"
                );

                return;
            }


            if (!data.session) {

                mostrarMensagemLogin(
                    "N\u00e3o foi poss\u00edvel iniciar a sess\u00e3o.",
                    "erro"
                );

                return;
            }


            await processarUsuarioAutenticado(
                data.session,
                true
            );


        } catch (erro) {

            console.error(
                "Erro inesperado no login:",
                erro
            );

            mostrarMensagemLogin(
                "N\u00e3o foi poss\u00edvel entrar. Tente novamente.",
                "erro"
            );

        } finally {

            if (botaoLogin) {
                botaoLogin.disabled = false;
                botaoLogin.textContent =
                    "Entrar";
            }
        }
    }


    // =====================================================
    // LOGOUT
    // =====================================================

    async function fazerLogout() {

        if (botaoSair) {

            botaoSair.disabled = true;
            botaoSair.textContent =
                "Saindo...";
        }


        try {

            const {
                error
            } =
                await supabaseV2.auth.signOut();


            if (error) {
                throw error;
            }


            if (window.contextoSaaS?.limpar) {
                window.contextoSaaS.limpar();
            }


            if (formLogin) {
                formLogin.reset();
            }


            mostrarMensagemLogin();
            mostrarLogin();


        } catch (erro) {

            console.error(
                "Erro ao sair:",
                erro
            );

            alert(
                "N\u00e3o foi poss\u00edvel sair da conta."
            );

        } finally {

            if (botaoSair) {
                botaoSair.disabled = false;
                botaoSair.textContent =
                    "Sair";
            }
        }
    }


    // =====================================================
    // VERIFICAR SESS\u00c3O EXISTENTE
    // =====================================================

    async function verificarSessao() {

        if (inicializando) {
            return;
        }

        inicializando = true;


        try {

            const {
                data,
                error
            } =
                await supabaseV2.auth.getSession();


            if (error) {
                throw error;
            }


            if (!data.session) {

                mostrarLogin();
                return;
            }


            await processarUsuarioAutenticado(
                data.session,
                true
            );


        } catch (erro) {

            console.error(
                "Erro ao verificar sess\u00e3o:",
                erro
            );

            mostrarLogin();

            mostrarMensagemLogin(
                "N\u00e3o foi poss\u00edvel verificar sua sess\u00e3o.",
                "erro"
            );

        } finally {

            inicializando = false;
        }
    }


    // =====================================================
    // EVENTOS DE AUTENTICA\u00c7\u00c3O
    // =====================================================

    supabaseV2.auth.onAuthStateChange(
        function (evento, session) {

            if (
                evento === "SIGNED_OUT" ||
                !session
            ) {

                if (window.contextoSaaS?.limpar) {
                    window.contextoSaaS.limpar();
                }

                mostrarLogin();
            }
        }
    );


    // =====================================================
    // ONBOARDING CONCLU\u00cdDO
    // =====================================================

    document.addEventListener(
        "onboarding:concluido",
        function () {

            if (window.contextoSaaS?.limpar) {
                window.contextoSaaS.limpar();
            }
        }
    );


    // =====================================================
    // EVENTOS
    // =====================================================

    if (formLogin) {

        formLogin.addEventListener(
            "submit",
            fazerLogin
        );
    }


    if (botaoSair) {

        botaoSair.addEventListener(
            "click",
            fazerLogout
        );
    }


    // =====================================================
    // API INTERNA DO ADMIN
    // =====================================================

    window.adminApp = {

        abrirPagina: abrirPagina,

        obterUsuario: function () {
            return usuarioAtual;
        },

        obterContexto: function () {
            return (
                window.contextoSaaS?.obter?.() ||
                null
            );
        },

        obterBarbeariaId: function () {
            return (
                window.contextoSaaS
                    ?.obterBarbeariaId?.() ||
                null
            );
        },

        estaAutenticado: function () {
            return Boolean(usuarioAtual);
        },

        obterPapel: obterPapelAtual,

        paginaPermitida: paginaPermitida,

        aplicarIdentidade:
            aplicarIdentidadeBarbearia,

        verificarSessao:
            verificarSessao
    };


    // =====================================================
    // INICIAR
    // =====================================================

    verificarSessao();

});

// =========================================================
// MENU LATERAL SOBREPOSTO
// A sidebar n\u00e3o ocupa espa\u00e7o da \u00e1rea de conte\u00fado.
// =========================================================
(function configurarMenuLateralSobreposto() {
    "use strict";

    function iniciar() {
        const painel = document.querySelector("#painel-admin");
        const sidebar = painel?.querySelector(".sidebar, .admin-sidebar");

        if (!painel || !sidebar) {
            return;
        }

        if (document.querySelector("#botao-menu-admin")) {
            return;
        }

        const botao = document.createElement("button");
        botao.id = "botao-menu-admin";
        botao.className = "botao-menu-admin";
        botao.type = "button";
        botao.setAttribute("aria-label", "Abrir menu");
        botao.setAttribute("aria-expanded", "false");
        botao.innerHTML = `
            <span></span>
            <span></span>
            <span></span>
        `;

        const fundo = document.createElement("div");
        fundo.id = "fundo-menu-admin";
        fundo.className = "fundo-menu-admin";
        fundo.setAttribute("aria-hidden", "true");

        painel.appendChild(botao);
        painel.appendChild(fundo);

        function definirAberto(aberto) {
            painel.classList.toggle("menu-admin-aberto", aberto);
            botao.setAttribute("aria-expanded", String(aberto));
            botao.setAttribute(
                "aria-label",
                aberto ? "Fechar menu" : "Abrir menu"
            );
            document.body.classList.toggle("menu-admin-travado", aberto);
        }

        botao.addEventListener("click", function () {
            definirAberto(!painel.classList.contains("menu-admin-aberto"));
        });

        fundo.addEventListener("click", function () {
            definirAberto(false);
        });

        sidebar.addEventListener("click", function (event) {
            if (event.target.closest(".admin-menu-item, .sidebar-menu a")) {
                definirAberto(false);
            }
        });

        document.addEventListener("keydown", function (event) {
            if (event.key === "Escape") {
                definirAberto(false);
            }
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", iniciar);
    } else {
        iniciar();
    }
})();


// =============================================================
// MATRIZ CENTRAL DE PERMISSOES / BLOQUEIO POS-TESTE
// =============================================================
(function () {
    "use strict";
    let estado = null;
    let carregando = null;
    let geracao = 0;
    let alarme;
    let proximaConsulta = 0;

    function agendar(instante) {
        clearTimeout(alarme);
        proximaConsulta = instante;
        if (instante) {
            alarme = setTimeout(revisarSeNecessario, Math.min(2147483647, Math.max(0, instante - Date.now())));
        }
    }

    async function revisarSeNecessario() {
        if (!proximaConsulta) return;
        if (Date.now() < proximaConsulta) {
            agendar(proximaConsulta);
            return;
        }
        const anterior = estado;
        agendar(0);
        const novo = await carregar(true);
        if (novo && anterior !== novo &&
            (anterior?.teste?.expirado !== novo.teste?.expirado || anterior?.teste?.em_teste !== novo.teste?.em_teste || anterior?.ok !== novo.ok) &&
            document.querySelector("#pagina-planos.ativa")) {
            await window.adminPlanos?.carregar?.();
        }
    }

    function sincronizar() {
        // A hora local apenas agenda a consulta. O Supabase decide se o teste terminou.
        agendar(0);
        const fim = Date.parse(estado?.teste?.termina_em);
        if (estado?.ok === false) {
            agendar(Date.now() + 60000);
        } else if (estado?.teste?.em_teste && !estado.acesso_bloqueado && Number.isFinite(fim)) {
            agendar(fim > Date.now() ? fim + 200 : Date.now() + 60000);
        }
        const rotulo = document.getElementById("easygend-sidebar-plano");
        if (rotulo) {
            if (!estado?.ok) rotulo.textContent = "Plano indisponível";
            else if (estado.teste?.em_teste && estado.teste.expirado) rotulo.textContent = "Teste encerrado";
            else if (estado.acesso_bloqueado) rotulo.textContent = "Acesso suspenso";
            else if (estado.teste?.em_teste) rotulo.textContent = "Teste grátis";
            else rotulo.textContent = estado.plano?.nome || "Plano não identificado";
        }
        aplicarBloqueio();
        window.dispatchEvent(new CustomEvent("permissoes:atualizadas", {detail: estado}));
    }

    async function carregar(forcar = false) {
        const loja = window.contextoSaaS?.obterBarbeariaId?.();
        if (!loja || typeof supabaseV2 === "undefined" || !supabaseV2) return null;
        if (carregando) return carregando;
        if (estado && !forcar && (!proximaConsulta || Date.now() < proximaConsulta)) return estado;
        const ciclo = geracao;
        const aindaAtual = () => geracao === ciclo && window.contextoSaaS?.obterBarbeariaId?.() === loja;
        carregando = (async () => {
            let dados;
            try {
                const {data,error} = await supabaseV2.rpc("obter_permissoes_saas", {p_barbearia_id:loja});
                if (!aindaAtual()) return null;
                if (error || data?.ok !== true || typeof data.acesso_bloqueado !== "boolean") {
                    throw new Error("Resposta de permissões indisponível.");
                }
                dados = data;
            } catch (erro) {
                if (!aindaAtual()) return null;
                console.warn("Não foi possível atualizar as permissões. Nova tentativa automática.", erro);
                dados = {ok:false, acesso_bloqueado:true, recursos:{}, papel:window.contextoSaaS?.obterPapel?.()};
            }
            estado = dados;
            sincronizar();
            return estado;
        })();
        try { return await carregando; } finally { if (geracao === ciclo) carregando = null; }
    }

    function permitido(recurso) {
        return estado?.ok === true && estado.acesso_bloqueado === false && estado.recursos?.[recurso] === true;
    }

    function abrirPlanos() {
        if (window.contextoSaaS?.obterPapel?.() !== "admin") return;
        document.querySelector('.admin-menu-item[data-pagina="planos"]')?.click();
    }

    function aplicarBloqueio() {
        const ativo = estado?.acesso_bloqueado === true;
        document.body.classList.toggle("assinatura-expirada", ativo);
        document.querySelectorAll(".bloqueio-assinatura-expirada").forEach(el => el.remove());
        document.querySelectorAll("[data-eg-suspenso]").forEach(el => {
            el.inert = false;
            el.removeAttribute("data-eg-suspenso");
        });
        if (!ativo) return;
        const admin = estado.papel === "admin";
        const falha = !estado.ok;
        const teste = estado.teste?.em_teste && estado.teste?.expirado;
        const titulo = falha ? "Não foi possível verificar o acesso" :
            teste ? "Seu período de teste terminou" : "Assinatura sem acesso ativo";
        const detalhe = falha ? "Confira a conexão e tente novamente." :
            admin ? "Seus dados continuam salvos. Escolha um plano para continuar usando o EasyGend." :
            "Peça ao administrador do estabelecimento para verificar a assinatura.";
        document.querySelectorAll(".pagina-admin:not(#pagina-planos) > *, .easygend-busca-global, .easygend-notificacao").forEach(el => {
            if (!el.inert) {
                el.inert = true;
                el.setAttribute("data-eg-suspenso", "");
            }
        });
        document.querySelectorAll(".pagina-admin:not(#pagina-planos)").forEach(pagina => {
            const camada = document.createElement("div");
            camada.className = "bloqueio-assinatura-expirada";
            camada.innerHTML = '<div class="bloqueio-assinatura-card" role="status"><strong></strong><p></p></div>';
            // Mantenha o aviso à vista mesmo em páginas longas no celular.
            Object.assign(camada.firstElementChild.style, {
                position:"sticky", alignSelf:"start", top:"80px",
                maxHeight:"calc(100dvh - 108px)", overflowY:"auto"
            });
            camada.querySelector("strong").textContent = titulo;
            camada.querySelector("p").textContent = detalhe;
            if (admin || falha) {
                const botao = document.createElement("button");
                botao.type = "button";
                botao.className = "botao-principal-admin";
                botao.textContent = falha ? "Tentar novamente" : "Escolher meu plano";
                botao.addEventListener("click", falha ? () => carregar(true) : abrirPlanos);
                camada.firstElementChild.appendChild(botao);
            }
            pagina.appendChild(camada);
        });
    }

    document.addEventListener("saas:contexto-limpo", () => {
        geracao++;
        estado = carregando = null;
        agendar(0);
        aplicarBloqueio();
    });
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) revisarSeNecessario();
    });
    window.addEventListener("pageshow", revisarSeNecessario);
    window.addEventListener("focus", revisarSeNecessario);
    window.addEventListener("online", () => {
        if (estado?.ok === false) carregar(true);
        else revisarSeNecessario();
    });
    window.permissoesSaaS = { carregar, permitido, obterEstado: () => estado, abrirPlanos };

// =========================================================
// RECUPERAÇÃO DE SENHA
// =========================================================
(function configurarRecuperacaoSenhaAdmin() {

    const blocoLogin =
        document.getElementById("bloco-login-admin");

    const blocoCadastro =
        document.getElementById("bloco-cadastro-admin");

    const blocoOnboarding =
        document.getElementById("bloco-onboarding-admin");

    const blocoRecuperar =
        document.getElementById("bloco-recuperar-senha-admin");

    const blocoNovaSenha =
        document.getElementById("bloco-nova-senha-admin");

    const botaoEsqueci =
        document.getElementById("botao-esqueci-senha");

    const botaoVoltar =
        document.getElementById("botao-voltar-login-recuperacao");

    const formRecuperar =
        document.getElementById("form-recuperar-senha-admin");

    const formNovaSenha =
        document.getElementById("form-nova-senha-admin");


    function mostrarSomente(bloco) {

        [
            blocoLogin,
            blocoCadastro,
            blocoOnboarding,
            blocoRecuperar,
            blocoNovaSenha
        ].forEach(item => {

            if (item) {
                item.style.display =
                    item === bloco
                        ? ""
                        : "none";
            }

        });
    }


    function mensagem(elemento, texto, sucesso = false) {

        if (!elemento) {
            return;
        }

        elemento.textContent = texto || "";

        elemento.style.color =
            sucesso
                ? "var(--cor-sucesso, #15803d)"
                : "";
    }


    function urlRetornoRecuperacao() {

        const url =
            new URL(
                window.location.href
            );

        url.search = "";
        url.hash = "";

        url.searchParams.set(
            "recuperar_senha",
            "1"
        );

        return url.toString();
    }


    function limparParametrosRecuperacao() {

        const url =
            new URL(
                window.location.href
            );

        [
            "code",
            "token",
            "token_hash",
            "type",
            "recuperar_senha",
            "error",
            "error_code",
            "error_description"
        ].forEach(chave => {
            url.searchParams.delete(chave);
        });

        url.hash = "";

        window.history.replaceState(
            {},
            document.title,
            url.pathname + url.search
        );
    }


    function fluxoRecuperacaoNaUrl() {

        const url =
            new URL(
                window.location.href
            );

        const parametrosHash =
            new URLSearchParams(
                url.hash.replace(/^#/, "")
            );

        return (
            url.searchParams.get("recuperar_senha") === "1" ||
            url.searchParams.get("type") === "recovery" ||
            parametrosHash.get("type") === "recovery"
        );
    }


    async function abrirNovaSenhaSeNecessario() {

        if (!fluxoRecuperacaoNaUrl()) {
            return false;
        }

        mostrarSomente(
            blocoNovaSenha
        );

        return true;
    }


    botaoEsqueci?.addEventListener(
        "click",
        () => {

            const emailLogin =
                document.getElementById("email-admin")
                    ?.value
                    ?.trim();

            const emailRecuperar =
                document.getElementById("recuperar-email-admin");

            if (
                emailRecuperar &&
                emailLogin
            ) {
                emailRecuperar.value =
                    emailLogin;
            }

            mensagem(
                document.getElementById("mensagem-recuperar-senha"),
                ""
            );

            mostrarSomente(
                blocoRecuperar
            );
        }
    );


    botaoVoltar?.addEventListener(
        "click",
        () => {

            mostrarSomente(
                blocoLogin
            );
        }
    );


    formRecuperar?.addEventListener(
        "submit",
        async evento => {

            evento.preventDefault();

            const email =
                document.getElementById("recuperar-email-admin")
                    ?.value
                    ?.trim();

            const status =
                document.getElementById("mensagem-recuperar-senha");

            const botao =
                document.getElementById("botao-enviar-recuperacao");

            if (!email) {
                mensagem(
                    status,
                    "Informe seu e-mail."
                );
                return;
            }

            try {

                if (botao) {
                    botao.disabled = true;
                }

                mensagem(
                    status,
                    "Enviando link..."
                );

                const {
                    error
                } =
                    await supabaseV2.auth.resetPasswordForEmail(
                        email,
                        {
                            redirectTo:
                                urlRetornoRecuperacao()
                        }
                    );

                if (error) {
                    throw error;
                }

                // Mensagem deliberadamente neutra para não revelar
                // se um e-mail está ou não cadastrado.
                mensagem(
                    status,
                    "Se existir uma conta com esse e-mail, você receberá um link para redefinir a senha.",
                    true
                );

            } catch (erro) {

                console.error(
                    "Erro ao solicitar recuperação de senha:",
                    erro
                );

                mensagem(
                    status,
                    "Não foi possível enviar o link agora. Tente novamente."
                );

            } finally {

                if (botao) {
                    botao.disabled = false;
                }
            }
        }
    );


    formNovaSenha?.addEventListener(
        "submit",
        async evento => {

            evento.preventDefault();

            const senha =
                document.getElementById("nova-senha-admin")
                    ?.value || "";

            const confirmar =
                document.getElementById("confirmar-nova-senha-admin")
                    ?.value || "";

            const status =
                document.getElementById("mensagem-nova-senha");

            const botao =
                document.getElementById("botao-salvar-nova-senha");

            if (Array.from(senha).length < 12) {
                mensagem(
                    status,
                    "A senha deve ter pelo menos 12 caracteres."
                );
                return;
            }

            if (senha !== confirmar) {
                mensagem(
                    status,
                    "As senhas não coincidem."
                );
                return;
            }

            try {

                if (botao) {
                    botao.disabled = true;
                }

                mensagem(
                    status,
                    "Salvando nova senha..."
                );

                const {
                    error
                } =
                    await supabaseV2.auth.updateUser(
                        {
                            password: senha
                        }
                    );

                if (error) {
                    throw error;
                }

                mensagem(
                    status,
                    "Senha alterada com sucesso. Você já pode entrar com a nova senha.",
                    true
                );

                window.eg67Recuperacao = false;
                formNovaSenha.reset();
                limparParametrosRecuperacao();
                try {
                    const saida = await supabaseV2.auth.signOut();
                    if (saida?.error) throw saida.error;
                } catch {
                    mensagem(
                        status,
                        "Senha alterada. Não foi possível encerrar a sessão. Volte ao painel e clique em Sair."
                    );
                    return;
                }

                setTimeout(
                    () => {
                        mostrarSomente(
                            blocoLogin
                        );
                    },
                    900
                );

            } catch (erro) {

                mensagem(
                    status,
                    erro?.code === "weak_password"
                        ? "Escolha outra senha com pelo menos 12 caracteres."
                        : erro?.code === "same_password"
                            ? "Escolha uma senha diferente da anterior."
                            : "Não foi possível salvar a senha. Confira sua conexão ou solicite outro link de recuperação."
                );

            } finally {

                if (botao) {
                    botao.disabled = false;
                }
            }
        }
    );


    supabaseV2.auth.onAuthStateChange(
        (evento) => {

            if (evento === "PASSWORD_RECOVERY") {
                window.eg67Recuperacao = true;

                mostrarSomente(
                    blocoNovaSenha
                );
            }
        }
    );


    window.eg67Recuperacao = Boolean(window.eg67Recuperacao || fluxoRecuperacaoNaUrl());
    window.addEventListener("eg67:recuperar",()=>mostrarSomente(blocoNovaSenha));
    abrirNovaSenhaSeNecessario();

})();


    document.addEventListener("DOMContentLoaded", () => setTimeout(() => carregar(), 700));
    window.addEventListener("contexto:alterado", () => carregar(true));
    window.addEventListener("onboarding:concluido", () => carregar(true));
    document.addEventListener("admin:pagina-aberta", () => { if (estado?.acesso_bloqueado) aplicarBloqueio(); });
})();