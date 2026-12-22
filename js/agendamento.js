// A reserva pública tem uma sessão própria, sem tokens do painel administrativo.
const egAgendaVisitante = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "eg-agenda-visitante" }
});

const estadoAgendamento = {
    etapa: 1,
    servicos: [],
    profissional: null,
    data: null,
    horario: null,
    cliente: {
        nome: "",
        whatsapp: ""
    }
};

let barbeariaPublica = null;

// A resposta de uma busca anterior não pode atualizar outra etapa ou outro mês.
let versaoBusca = 0;

function limparAgendaDaSelecao() {
    estadoAgendamento.data = null;
    estadoAgendamento.horario = null;
}

function limparProfissionalDaSelecao() {
    estadoAgendamento.profissional = null;
    limparAgendaDaSelecao();
}

function avisarSelecaoIncompativel() {
    mostrarEtapa(1);
    let aviso = document.querySelector("#aviso-combinacao");
    if (!aviso) {
        aviso = document.createElement("p");
        aviso.id = "aviso-combinacao";
        aviso.setAttribute("role", "alert");
        aviso.tabIndex = -1;
        aviso.style.cssText = "margin:0 0 16px;padding:14px 16px;border:1px solid currentColor;border-radius:12px;line-height:1.5;font-size:15px";
        listaServicos.before(aviso);
    }
    aviso.textContent = estadoAgendamento.servicos.length > 1
        ? "Nenhum profissional atende a todos os serviços selecionados. Desmarque um ou mais serviços e agende os demais separadamente."
        : "Este serviço ficou sem profissional disponível. Escolha outro serviço ou atualize a página.";
    aviso.focus({ preventScroll: true });
    aviso.scrollIntoView({ block: "center" });
}



// =====================================================
// PROTEÇÃO ANTI-BOT — CLOUDFLARE TURNSTILE
// =====================================================
// A Site Key é pública e pode ficar no frontend.
// A Secret Key permanece somente nos Secrets do Supabase.

const TURNSTILE_SITE_KEY =
    "0x4AAAAAAEzQRQJ6RxHM4V7H";

const TURNSTILE_SCRIPT_ID =
    "cloudflare-turnstile-script";

let turnstileWidgetId = null;
let turnstileTokenAgendamento = "";
let enviandoReserva = false;
let resultadoPendente = false;
const avisoSemResposta = "Não recebemos a confirmação. A reserva pode ter sido feita. Consulte o estabelecimento antes de tentar novamente.";
let etapaTurnstileAnterior = null;
let promessaScriptTurnstile = null;


function obterContainerTurnstile() {

    let container =
        document.querySelector(
            "#turnstile-agendamento-container"
        );

    if (container) {
        return container;
    }

    container = document.createElement("div");
    container.id =
        "turnstile-agendamento-container";

    container.hidden = true;
    container.style.margin = "16px 0";
    container.style.display = "flex";
    container.style.flexDirection = "column";
    container.style.alignItems = "center";
    container.style.gap = "8px";

    const titulo = document.createElement("p");
    titulo.textContent =
        "Verificação de segurança";
    titulo.style.margin = "0";
    titulo.style.fontSize = "0.9rem";
    titulo.style.opacity = "0.8";

    const widget = document.createElement("div");
    widget.id = "turnstile-agendamento-widget";

    const mensagem = document.createElement("p");
    mensagem.id =
        "turnstile-agendamento-mensagem";
    mensagem.textContent =
        "Carregando verificação de segurança...";
    mensagem.style.margin = "0";
    mensagem.style.fontSize = "0.82rem";
    mensagem.style.opacity = "0.75";
    mensagem.style.textAlign = "center";

    container.appendChild(titulo);
    container.appendChild(widget);
    container.appendChild(mensagem);

    // O widget precisa da largura da página, sem encobrir o botão fixo.
    document.querySelector("#resumo-final").after(container);
    return container;
}


function atualizarMensagemTurnstile(mensagem) {

    if (estadoAgendamento.etapa === 6 && !enviandoReserva) {
        botaoContinuar.textContent = turnstileTokenAgendamento ? "Confirmar agendamento ✓" : "Conclua a verificação ↓";
    }
    const elemento =
        document.querySelector(
            "#turnstile-agendamento-mensagem"
        );

    if (elemento) {
        elemento.textContent = mensagem || "";
    }
}


function carregarScriptTurnstile() {

    if (
        window.turnstile &&
        typeof window.turnstile.render === "function"
    ) {
        return Promise.resolve();
    }

    if (promessaScriptTurnstile) {
        return promessaScriptTurnstile;
    }

    promessaScriptTurnstile =
        new Promise(function (resolve, reject) {

            const existente =
                document.getElementById(
                    TURNSTILE_SCRIPT_ID
                );

            if (existente) {

                const aguardar = function () {

                    if (
                        window.turnstile &&
                        typeof window.turnstile.render ===
                            "function"
                    ) {
                        resolve();
                        return;
                    }

                    window.setTimeout(
                        aguardar,
                        100
                    );
                };

                aguardar();
                return;
            }

            const script =
                document.createElement("script");

            script.id = TURNSTILE_SCRIPT_ID;
            script.src =
                "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
            script.async = true;
            script.defer = true;

            script.onload = function () {

                if (
                    window.turnstile &&
                    typeof window.turnstile.render ===
                        "function"
                ) {
                    resolve();
                    return;
                }

                reject(
                    new Error(
                        "TURNSTILE_NAO_CARREGADO"
                    )
                );
            };

            script.onerror = function () {
                reject(
                    new Error(
                        "TURNSTILE_SCRIPT_FALHOU"
                    )
                );
            };

            document.head.appendChild(script);
        });

    return promessaScriptTurnstile;
}


async function renderizarTurnstileAgendamento() {

    obterContainerTurnstile();

    try {

        await carregarScriptTurnstile();

        if (turnstileWidgetId !== null) {
            return;
        }

        atualizarMensagemTurnstile(
            "Conclua a verificação para confirmar o agendamento."
        );

        turnstileWidgetId =
            window.turnstile.render(
                "#turnstile-agendamento-widget",
                {
                    sitekey:
                        TURNSTILE_SITE_KEY,
                    action:
                        "agendamento_publico",
                    theme: "auto",
                    size: window.innerWidth < 350 ? "compact" : "normal",
                    callback: function (token) {

                        turnstileTokenAgendamento =
                            String(token || "");

                        atualizarMensagemTurnstile(
                            turnstileTokenAgendamento
                                ? "Verificação concluída."
                                : "Conclua a verificação de segurança."
                        );

                        if (
                            estadoAgendamento.etapa === 6
                        ) {
                            botaoContinuar.disabled =
                                enviandoReserva || !turnstileTokenAgendamento;
                        }
                    },
                    "expired-callback": function () {

                        turnstileTokenAgendamento = "";

                        atualizarMensagemTurnstile(
                            "A verificação expirou. Faça novamente."
                        );

                        if (
                            estadoAgendamento.etapa === 6
                        ) {
                            botaoContinuar.disabled = true;
                        }
                    },
                    "error-callback": function () {

                        turnstileTokenAgendamento = "";

                        atualizarMensagemTurnstile(
                            "Não foi possível carregar a verificação. Tente novamente."
                        );

                        if (
                            estadoAgendamento.etapa === 6
                        ) {
                            botaoContinuar.disabled = true;
                        }
                    }
                }
            );

    } catch (erro) {

        console.error(
            "Erro ao carregar Turnstile:",
            erro
        );

        atualizarMensagemTurnstile(
            "Não foi possível carregar a verificação de segurança."
        );

        turnstileTokenAgendamento = "";

        if (
            estadoAgendamento.etapa === 6
        ) {
            botaoContinuar.disabled = true;
        }
    }
}


function reiniciarTurnstileAgendamento() {

    turnstileTokenAgendamento = "";

    if (
        window.turnstile &&
        turnstileWidgetId !== null
    ) {
        try {
            window.turnstile.reset(
                turnstileWidgetId
            );
        } catch (erro) {
            console.warn(
                "Não foi possível reiniciar Turnstile:",
                erro
            );
        }
    }

    if (
        estadoAgendamento.etapa === 6
    ) {
        botaoContinuar.disabled = true;
    }
}


function sincronizarTurnstileComEtapa(etapa) {

    const container =
        obterContainerTurnstile();

    if (etapa !== 6) {

        container.hidden = true;
        container.style.display = "none";

        if (etapaTurnstileAnterior === 6) {
            turnstileTokenAgendamento = "";
        }

        etapaTurnstileAnterior = etapa;
        return;
    }

    container.hidden = false;
    container.style.display = "flex";

    const entrouAgoraNaEtapa =
        etapaTurnstileAnterior !== 6;

    etapaTurnstileAnterior = 6;

    if (entrouAgoraNaEtapa) {

        turnstileTokenAgendamento = "";
        botaoContinuar.disabled = true;

        if (
            window.turnstile &&
            turnstileWidgetId !== null
        ) {
            try {
                window.turnstile.reset(
                    turnstileWidgetId
                );
            } catch (erro) {
                console.warn(
                    "Não foi possível reiniciar Turnstile:",
                    erro
                );
            }
        }
    }

    renderizarTurnstileAgendamento();
}


async function extrairMensagemErroEdge(erro) {

    const fallback =
        "Não foi possível confirmar o agendamento.";

    try {

        const resposta = erro?.context;

        if (
            resposta &&
            typeof resposta.clone === "function"
        ) {
            const corpo =
                await resposta.clone().json();

            if (
                corpo &&
                typeof corpo.message === "string" &&
                corpo.message.trim()
            ) {
                return corpo.message.trim();
            }
        }

    } catch (_) {
        // Nunca expõe detalhes técnicos do erro ao cliente.
    }

    return fallback;
}


function escaparHtml(valor) {
    return String(valor ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}


// =====================================================
// FUSO HORÁRIO DA BARBEARIA
// =====================================================
// new Date() + setHours() + toISOString() sempre calculam
// no fuso do navegador do visitante, não no fuso da
// barbearia. Se o cliente estiver com o aparelho em outro
// fuso, o horário agendado sai errado. Esta função converte
// um horário "de parede" (ano/mês/dia/hora/minuto) no fuso
// da barbearia para o instante UTC correto, sem depender de
// biblioteca externa.

function converterParaUtcNoFusoDaBarbearia(
    ano,
    mes,
    dia,
    hora,
    minuto,
    timeZone
) {

    if (!timeZone) {
        // Sem fuso configurado, mantém o comportamento antigo
        // (fuso do navegador) como último recurso.
        return new Date(
            ano,
            mes - 1,
            dia,
            hora,
            minuto,
            0,
            0
        );
    }

    const palpiteUtc =
        Date.UTC(
            ano,
            mes - 1,
            dia,
            hora,
            minuto,
            0
        );

    const partes =
        new Intl.DateTimeFormat("en-US", {
            timeZone,
            hourCycle: "h23",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit"
        })
            .formatToParts(new Date(palpiteUtc))
            .reduce(
                function (acumulado, parte) {
                    acumulado[parte.type] = parte.value;
                    return acumulado;
                },
                {}
            );

    const comoSeFosseUtc =
        Date.UTC(
            Number(partes.year),
            Number(partes.month) - 1,
            Number(partes.day),
            Number(partes.hour),
            Number(partes.minute),
            Number(partes.second)
        );

    const offsetMs =
        comoSeFosseUtc - palpiteUtc;

    return new Date(palpiteUtc - offsetMs);
}


function timezoneDaBarbearia() {
    return (
        barbeariaPublica?.timezone ||
        "America/Sao_Paulo"
    );
}



async function carregarBarbeariaPublica() {

    const parametros =
        new URLSearchParams(
            window.location.search
        );

    const slug =
        parametros.get("barbearia") ||
        parametros.get("slug");


    if (!slug) {

        throw new Error(
            "LINK_PUBLICO_SEM_BARBEARIA"
        );
    }


    const {
        data: dadosBarbearia,
        error
    } =
        await egAgendaVisitante
            .rpc(
                "obter_barbearia_publica",
                {
                    p_slug: slug
                }
            );

    const data =
        Array.isArray(dadosBarbearia) &&
        dadosBarbearia.length
            ? dadosBarbearia[0]
            : null;


    if (error) {

        console.error(
            "Erro ao carregar barbearia:",
            error
        );

        throw error;
    }


    if (!data) {

        throw new Error(
            "BARBEARIA_PUBLICA_NAO_ENCONTRADA"
        );
    }


    barbeariaPublica = data;
    mesCalendario = hojeNaBarbearia();
    mesCalendario.setDate(1);

    aplicarIdentidadeBarbearia();

    return data;
}


function obterBarbeariaId() {

    if (!barbeariaPublica?.id) {

        throw new Error(
            "Barbearia pública ainda não foi carregada."
        );
    }

    return barbeariaPublica.id;
}


function gerarIniciaisMarca(nome) {

    const palavras =
        String(nome || "")
            .trim()
            .split(/\s+/)
            .filter(Boolean);


    if (!palavras.length) {
        return "B";
    }


    if (palavras.length === 1) {

        return palavras[0]
            .slice(0, 2)
            .toUpperCase();
    }


    return (
        palavras[0].charAt(0) +
        palavras[palavras.length - 1].charAt(0)
    ).toUpperCase();
}


function aplicarIdentidadeBarbearia() {

    if (!barbeariaPublica) {
        return;
    }


    const nome =
        String(
            barbeariaPublica.nome ||
            "Barbearia"
        ).trim();


    const tituloPagina =
        document.querySelector(
            "#titulo-pagina"
        );

    const marcaSimbolo =
        document.querySelector(
            "#marca-simbolo"
        );

    const marcaNome =
        document.querySelector(
            "#marca-nome"
        );

    const marcaSubtitulo =
        document.querySelector(
            "#marca-subtitulo"
        );

    const etiquetaBarbearia =
        document.querySelector(
            "#etiqueta-barbearia"
        );


    document.title =
        `Agendamento | ${nome}`;


    if (tituloPagina) {

        tituloPagina.textContent =
            `Agendamento | ${nome}`;
    }


    if (marcaSimbolo) {

        marcaSimbolo.textContent =
            gerarIniciaisMarca(nome);
    }


    if (marcaNome) {

        marcaNome.textContent =
            nome.toUpperCase();
    }


    if (marcaSubtitulo) {

        marcaSubtitulo.textContent =
            "BARBEARIA";
    }


    if (etiquetaBarbearia) {

        etiquetaBarbearia.textContent =
            "AGENDAMENTO ONLINE";
    }
}
const listaServicos = document.querySelector("#lista-servicos");
const botaoContinuar = document.querySelector("#botao-continuar");
const resumoRapido = document.querySelector("#resumo-rapido");
const resumoFinal =
    document.querySelector("#resumo-final");

const formularioCliente =
    
    document.querySelector("#formulario-cliente");

const inputClienteNome =
    document.querySelector("#cliente-nome");

const inputClienteWhatsapp =
    document.querySelector("#cliente-whatsapp");

const inputClienteCienciaPrivacidade =
    document.querySelector(
        "#cliente-ciencia-privacidade"
    );

    inputClienteWhatsapp.addEventListener(
    "input",
    function () {

        let numero = inputClienteWhatsapp.value.replace(/\D/g, "");
        if (/^55[0-9]{10,11}$/.test(numero)) numero = numero.slice(2);
        if (numero.length > 11) return;

        if (numero.length <= 2) {

            inputClienteWhatsapp.value =
                numero.length > 0
                    ? `(${numero}`
                    : "";

            return;
        }

        if (numero.length <= 7) {

            inputClienteWhatsapp.value =
                `(${numero.slice(0, 2)}) ${numero.slice(2)}`;

            return;
        }

        inputClienteWhatsapp.value =
            `(${numero.slice(0, 2)}) ` +
            `${numero.slice(2, 7)}-` +
            `${numero.slice(7, 11)}`;
    }
);

async function carregarServicos() {
    const orientacao = listaServicos.closest(".etapa")?.querySelector(".cabecalho-etapa p");
    if (orientacao) orientacao.textContent =
        "Escolha um ou mais serviços que possam ser feitos pelo mesmo profissional.";
    document.querySelector("#aviso-combinacao")?.remove();

    const { data: servicos, error } = await egAgendaVisitante
        .rpc(
            "listar_servicos_publico",
            {
                p_barbearia_id:
                    obterBarbeariaId()
            }
        );


    if (error) {

        console.error(
            "Erro ao carregar serviços:",
            error
        );

        listaServicos.innerHTML = `
            <div class="estado-carregando">
                <p>
                    Não foi possível carregar os serviços.
                </p>
            </div>
        `;

        return;
    }


    if (!servicos || servicos.length === 0) {

        listaServicos.innerHTML = `
            <div class="estado-carregando">
                <p>
                    Nenhum serviço disponível.
                </p>
            </div>
        `;

        return;
    }


    listaServicos.innerHTML = "";


    servicos.forEach(function (servico) {

        const card = document.createElement("article");

        card.className = "card-servico";

        card.dataset.id = servico.id;


        card.innerHTML = `

            <div class="seletor-card">
                +
            </div>

            <h3>
                ${escaparHtml(servico.nome)}
            </h3>

            <p>
                ${escaparHtml(servico.descricao || "Serviço profissional")}
            </p>

            <div class="servico-informacoes">

                <span class="servico-preco">
                    ${formatarDinheiro(servico.preco)}
                </span>

                <span class="servico-duracao">
                    ${formatarDuracao(servico.duracao_minutos)}
                </span>

            </div>

        `;


        card.addEventListener(
            "click",
            function () {

                selecionarServico(
                    servico,
                    card
                );

            }
        );


        habilitarEscolha(card);
        listaServicos.appendChild(card);

    });

}


function habilitarEscolha(card) {
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    card.setAttribute("aria-pressed", "false");
    card.querySelector(".seletor-card")?.setAttribute("aria-hidden", "true");
    card.addEventListener("keydown", e => {
        if (e.key !== " " && e.key !== "Enter") return;
        e.preventDefault();
        if (!e.repeat) card.click();
    });
}

function selecionarServico(servico, card) {
    document.querySelector("#aviso-combinacao")?.remove();
    limparProfissionalDaSelecao();

    const indice = estadoAgendamento.servicos
        .findIndex(function (item) {
            return item.id === servico.id;
        });


    card.setAttribute("aria-pressed", String(indice === -1));
    if (indice === -1) {

        estadoAgendamento.servicos.push(servico);

        card.classList.add("selecionado");

        card.querySelector(
            ".seletor-card"
        ).textContent = "✓";

    } else {

        estadoAgendamento.servicos.splice(
            indice,
            1
        );

        card.classList.remove("selecionado");

        card.querySelector(
            ".seletor-card"
        ).textContent = "+";

    }


    atualizarResumoServicos();

}


function atualizarResumoServicos() {

    const quantidade =
        estadoAgendamento.servicos.length;


    if (quantidade === 0) {

        resumoRapido.innerHTML = `
            <span>
                Nenhum serviço selecionado
            </span>
        `;

        botaoContinuar.disabled = true;

        return;
    }


    const valorTotal =
        estadoAgendamento.servicos.reduce(
            function (total, servico) {

                return total +
                    Number(servico.preco);

            },
            0
        );


    const duracaoTotal =
        estadoAgendamento.servicos.reduce(
            function (total, servico) {

                return total +
                    Number(servico.duracao_minutos);

            },
            0
        );


    resumoRapido.innerHTML = `
        <strong>
            ${quantidade}
            ${quantidade === 1
                ? "serviço"
                : "serviços"}
        </strong>

        &nbsp;•&nbsp;

        ${formatarDuracao(duracaoTotal)}

        &nbsp;•&nbsp;

        <strong>
            ${formatarDinheiro(valorTotal)}
        </strong>
    `;


    botaoContinuar.disabled = false;

}


function formatarDinheiro(valor) {

    return Number(valor).toLocaleString(
        "pt-BR",
        {
            style: "currency",
            currency: "BRL"
        }
    );

}


function formatarDuracao(minutos) {

    minutos = Number(minutos);

    if (minutos < 60) {
        return `${minutos} min`;
    }


    const horas =
        Math.floor(minutos / 60);

    const restante =
        minutos % 60;


    if (restante === 0) {
        return `${horas}h`;
    }


    return `${horas}h ${restante}min`;

}

const etapas = document.querySelectorAll(".etapa");
const botaoVoltar = document.querySelector("#botao-voltar");

const etapaAtualTexto =
    document.querySelector("#etapa-atual-texto");

const porcentagemProgresso =
    document.querySelector("#porcentagem-progresso");

const barraProgresso =
    document.querySelector(
        "#barra-progresso-preenchimento"
    );


function mostrarEtapa(numeroEtapa) {
    versaoBusca++;

    estadoAgendamento.etapa = numeroEtapa;
    window.scrollTo({top: 0, behavior: "instant"});

    etapas.forEach(function (etapa) {

        etapa.classList.remove("ativa");

        if (
            Number(etapa.dataset.etapa) ===
            numeroEtapa
        ) {
            etapa.classList.add("ativa");
        }

    });


    const porcentagem =
        Math.round(
            (numeroEtapa / 6) * 100
        );


    etapaAtualTexto.textContent =
        `Etapa ${numeroEtapa} de 6`;

    porcentagemProgresso.textContent =
        `${porcentagem}%`;

    barraProgresso.style.width =
        `${porcentagem}%`;


    botaoVoltar.disabled =
        numeroEtapa === 1;


    atualizarBotaoContinuar();

}
function renderizarResumoFinal() {

    if (!resumoFinal) {
        return;
    }

    const servicos =
        estadoAgendamento.servicos || [];

    const profissional =
        estadoAgendamento.profissional;

    const cliente =
        estadoAgendamento.cliente || {};

    const nomeCliente =
        cliente.nome || "-";

    const whatsappCliente =
        cliente.whatsapp || "-";

        const duracaoTotal =
        calcularDuracaoTotal();


        function formatarWhatsApp(numero) {

    const somenteNumeros =
        String(numero || "")
            .replace(/\D/g, "");

    if (somenteNumeros.length === 11) {

        return somenteNumeros.replace(
            /(\d{2})(\d{5})(\d{4})/,
            "($1) $2-$3"
        );
    }

    if (somenteNumeros.length === 10) {

        return somenteNumeros.replace(
            /(\d{2})(\d{4})(\d{4})/,
            "($1) $2-$3"
        );
    }

    return numero || "-";
}

const horario =
    estadoAgendamento.horario || "-";

let horarioFinal = "-";

if (
    horario !== "-" &&
    duracaoTotal > 0
) {

    const partesHorario =
        horario.split(":");

    const minutosInicio =
        Number(partesHorario[0]) * 60 +
        Number(partesHorario[1]);

    const minutosFim =
        minutosInicio +
        duracaoTotal;

    const horaFim =
        String(
            Math.floor(minutosFim / 60)
        ).padStart(2, "0");

    const minutoFim =
        String(
            minutosFim % 60
        ).padStart(2, "0");

    horarioFinal =
        `${horario} — ${horaFim}:${minutoFim}`;
}

    // ==============================
    // DURAÇÃO
    // ==============================

    
    const horas =
        Math.floor(duracaoTotal / 60);

    const minutos =
        duracaoTotal % 60;

    let textoDuracao = "";

    if (horas > 0) {

        textoDuracao = `${horas}h`;

        if (minutos > 0) {
            textoDuracao += ` ${minutos}min`;
        }

    } else {

        textoDuracao =
            `${minutos} min`;
    }


    // ==============================
    // VALOR
    // ==============================

    const valorTotal =
        servicos.reduce(
            function (total, servico) {

                return (
                    total +
                    Number(servico.preco || 0)
                );
            },
            0
        );


    // ==============================
    // DATA
    // ==============================

    let dataFormatada = "-";

    if (estadoAgendamento.data) {

        let dataLocal;

        if (
            typeof estadoAgendamento.data === "string"
        ) {

            const partes =
                estadoAgendamento.data.split("-");

            dataLocal =
                new Date(
                    Number(partes[0]),
                    Number(partes[1]) - 1,
                    Number(partes[2])
                );

        } else {

            dataLocal =
                new Date(
                    estadoAgendamento.data
                );
        }

        dataFormatada =
            dataLocal.toLocaleDateString(
                "pt-BR",
                {
                    weekday: "long",
                    day: "2-digit",
                    month: "long",
                    year: "numeric"
                }
            );
    }


    // ==============================
    // SERVIÇOS
    // ==============================

    const nomesServicos =
        servicos
            .map(
                function (servico) {
                    return servico.nome;
                }
            )
            .join(" + ");


    // ==============================
    // HTML DO RESUMO
    // ==============================

    resumoFinal.innerHTML = `
        <div class="resumo-final-linha">
            <span>Cliente</span>
            <strong>
                ${escaparHtml(
    nomeCliente.charAt(0).toUpperCase() +
    nomeCliente.slice(1)
)}
            </strong>
        </div>

        <div class="resumo-final-linha">
            <span>WhatsApp</span>
            <strong>
                ${escaparHtml(formatarWhatsApp(whatsappCliente).replace(
    /(\(\d{2}\))\s\d{4,5}-(\d{4})/,
    "$1 *****-$2"
))}
            </strong>
        </div>

        <div class="resumo-final-linha">
            <span>Profissional</span>
            <strong>
                ${escaparHtml(
                    profissional
                        ? profissional.nome
                        : "-"
                )}
            </strong>
        </div>

        <div class="resumo-final-linha">
            <span>Serviços</span>
            <strong>
                ${escaparHtml(nomesServicos || "-")}
            </strong>
        </div>

        <div class="resumo-final-linha">
            <span>Data</span>
            <strong>
                ${dataFormatada}
            </strong>
        </div>

        <div class="resumo-final-linha">
            <span>Horário</span>
            <strong>
                ${horarioFinal}
            </strong>
        </div>

        <div class="resumo-final-linha">
            <span>Duração</span>
            <strong>
                ${textoDuracao}
            </strong>
        </div>

        <div class="resumo-final-total">
            <span>Total</span>

            <strong>
                ${
                    valorTotal.toLocaleString(
                        "pt-BR",
                        {
                            style: "currency",
                            currency: "BRL"
                        }
                    )
                }
            </strong>
        </div>
    `;
}

function atualizarBotaoContinuar() {

    const etapa =
        estadoAgendamento.etapa;

    sincronizarTurnstileComEtapa(etapa);
    if (etapa !== 6) botaoContinuar.innerHTML = 'Continuar <span>→</span>';


    if (etapa === 1) {

        botaoContinuar.disabled =
            estadoAgendamento.servicos.length === 0;


    }


    if (etapa === 2) {

        botaoContinuar.disabled =
            !estadoAgendamento.profissional;

    }


    if (etapa === 3) {

        botaoContinuar.disabled =
            !estadoAgendamento.data;

    }


    if (etapa === 4) {

        botaoContinuar.disabled =
            !estadoAgendamento.horario;

    }


    if (etapa === 5) {

        botaoContinuar.disabled = false;

    }


    if (etapa === 6) {

        botaoContinuar.disabled =
            enviandoReserva || !turnstileTokenAgendamento;

        botaoContinuar.textContent = turnstileTokenAgendamento ? "Confirmar agendamento ✓" : "Conclua a verificação ↓";

        renderizarResumoFinal();

    }

}
async function finalizarAgendamento() {
    if (enviandoReserva || estadoAgendamento.etapa !== 6) return;

    if (!estadoAgendamento.profissional) {
        alert("Profissional não selecionado.");
        return;
    }

    if (!estadoAgendamento.data) {
        alert("Data não selecionada.");
        return;
    }

    if (!estadoAgendamento.horario) {
        alert("Horário não selecionado.");
        return;
    }

    if (!estadoAgendamento.cliente.nome) {
        alert("Informe seu nome.");
        return;
    }

    if (!estadoAgendamento.cliente.whatsapp) {
        alert("Informe seu WhatsApp.");
        return;
    }

    if (
        !inputClienteCienciaPrivacidade?.checked
    ) {
        alert(
            "Confirme a ciência sobre a Política de Privacidade antes de finalizar."
        );
        mostrarEtapa(5);
        return;
    }

    if (!estadoAgendamento.servicos.length) {
        alert("Selecione pelo menos um serviço.");
        return;
    }


    const [hora, minuto] =
        estadoAgendamento.horario
            .split(":")
            .map(Number);


    const inicio =
        converterParaUtcNoFusoDaBarbearia(
            estadoAgendamento.data.getFullYear(),
            estadoAgendamento.data.getMonth() + 1,
            estadoAgendamento.data.getDate(),
            hora,
            minuto,
            timezoneDaBarbearia()
        );


    if (horarioExpirado(inicio)) return;

    const idsServicos =
        estadoAgendamento.servicos.map(
            function (servico) {
                return servico.id;
            }
        );


    if (!turnstileTokenAgendamento) {
        alert("Conclua a verificação de segurança antes de confirmar.");
        atualizarBotaoContinuar();
        return;
    }
    if (resultadoPendente && !window.confirm(
        "A tentativa anterior ficou sem resposta. Já conferiu com o estabelecimento? Se a reserva já existe, toque em Cancelar. Deseja enviar um novo pedido?"
    )) return;

    enviandoReserva = true;
    botaoMeuAgendamento.disabled = true;
    botaoContinuar.disabled = true;
    botaoVoltar.disabled = true;
    botaoContinuar.textContent = "Confirmando...";
    let temporizador;
    let data;
    let conflito = false;
    let mensagem = avisoSemResposta;
    try {
        const pedido = egAgendaVisitante.functions.invoke(
            "criar-agendamento-publico-seguro",
            {
                body: {
                    turnstile_token: turnstileTokenAgendamento,
                    barbearia_id: obterBarbeariaId(),
                    profissional_id: estadoAgendamento.profissional.id,
                    nome: estadoAgendamento.cliente.nome,
                    whatsapp: estadoAgendamento.cliente.whatsapp,
                    inicio: inicio.toISOString(),
                    servicos: idsServicos
                }
            }
        );
        // O prazo encerra apenas a espera da tela. O servidor pode ter gravado.
        const limite = new Promise((_, rejeitar) => {
            temporizador = setTimeout(() => rejeitar(new Error("SEM_RESPOSTA")), 30000);
        });
        const resposta = await Promise.race([pedido, limite]);
        if (resposta?.error) {
            const status = resposta.error.context?.status;
            if (status === 409) {
                conflito = true;
                mensagem = "Esse horário ficou indisponível. Escolha outro horário.";
            } else if ([400, 401, 403, 422, 429].includes(status)) {
                mensagem = await extrairMensagemErroEdge(resposta.error);
            }
        } else {
            const reserva = resposta?.data?.data;
            if (typeof reserva?.agendamento_id === "string" && reserva.agendamento_id.trim()) {
                data = reserva;
            }
        }
    } catch {
        // Não reenviar automaticamente quando o resultado for desconhecido.
        mensagem = avisoSemResposta;
    } finally {
        clearTimeout(temporizador);
        enviandoReserva = false;
        botaoMeuAgendamento.disabled = false;
        botaoVoltar.disabled = false;
    }

    if (!data) {
        if (mensagem === avisoSemResposta) resultadoPendente = true;
        alert(mensagem);
        if (conflito) {
            estadoAgendamento.horario = null;
            mostrarEtapa(4);
            await carregarHorariosDisponiveis();
        } else {
            reiniciarTurnstileAgendamento();
            atualizarBotaoContinuar();
        }
        return;
    }

    resultadoPendente = false;
    const salvo = salvarTokenAgendamentoCliente(data.token_cliente);
    mostrarComprovante(data, inicio, salvo);

    estadoAgendamento.etapa = 1;
    estadoAgendamento.servicos = [];
    estadoAgendamento.profissional = null;
    estadoAgendamento.data = null;
    estadoAgendamento.horario = null;

    estadoAgendamento.cliente.nome = "";
    estadoAgendamento.cliente.whatsapp = "";

    if (inputClienteCienciaPrivacidade) {
        inputClienteCienciaPrivacidade.checked =
            false;
    }

    inputClienteNome.value = "";
    inputClienteWhatsapp.value = "";

    atualizarResumoServicos();
    mostrarEtapa(1);
    listaServicos.textContent = "Atualizando serviços...";
    try {
        await carregarServicos();
    } catch {
        listaServicos.textContent = "Reserva confirmada. Atualize a página para ver os serviços.";
    }
}

botaoContinuar.addEventListener(
    "click",
    async function () {

        const etapa =
            estadoAgendamento.etapa;


        if (etapa === 1) {

            if (!estadoAgendamento.servicos.length) return;
            document.querySelector("#aviso-combinacao")?.remove();
            limparProfissionalDaSelecao();
            mostrarEtapa(2);

            await carregarProfissionais();

            return;
        }


        if (etapa === 2) {

    if (!estadoAgendamento.profissional) return;
    limparAgendaDaSelecao();
    mostrarEtapa(3);

    await carregarCalendario();

    return;

}

if (etapa === 3) {
    if (!estadoAgendamento.data) return;
    estadoAgendamento.horario = null;
    mostrarEtapa(4);

    await carregarHorariosDisponiveis();

    return;

}


if (etapa === 5) {

    if (!formularioCliente.checkValidity()) {
        formularioCliente.reportValidity();
        return;
    }

    if (
        !inputClienteCienciaPrivacidade?.checked
    ) {
        alert(
            "Leia a Política de Privacidade e marque a ciência sobre o uso dos seus dados para continuar."
        );
        return;
    }

    if (![10,11].includes(inputClienteWhatsapp.value.replace(/\D/g, "").length)) {
        alert("Confira o WhatsApp com DDD.");
        inputClienteWhatsapp.focus();
        return;
    }
    estadoAgendamento.cliente.nome =
        inputClienteNome.value.trim();

    estadoAgendamento.cliente.whatsapp =
        inputClienteWhatsapp.value
            .replace(/\D/g, "");

    mostrarEtapa(6);

    return;
}
if (etapa === 6) {

    await finalizarAgendamento();

    return;
}

if (etapa < 6) {

    mostrarEtapa(etapa + 1);

}


        

    }
);


botaoVoltar.addEventListener(
    "click",
    function () {

        const etapa =
            estadoAgendamento.etapa;


        if (etapa > 1) {

            mostrarEtapa(etapa - 1);

        }

    }
);

async function carregarProfissionais() {
    const busca = ++versaoBusca;

    const listaProfissionais =
        document.querySelector(
            "#lista-profissionais"
        );


    listaProfissionais.innerHTML = `
        <div class="estado-carregando">
            <div class="loader"></div>
            <p>
                Buscando profissionais...
            </p>
        </div>
    `;


    const idsServicos =
        estadoAgendamento.servicos.map(
            function (servico) {
                return servico.id;
            }
        );


    const {
        data: vinculos,
        error
    } = await egAgendaVisitante
        .rpc(
            "listar_profissional_servicos_publico",
            {
                p_barbearia_id:
                    obterBarbeariaId(),
                p_servicos:
                    idsServicos
            }
        );


    if (busca !== versaoBusca) return;
    if (error) {

        console.error(
            "Erro ao carregar profissionais:",
            error
        );

        listaProfissionais.innerHTML = `
            <div class="estado-carregando">
                <p>
                    Não foi possível carregar
                    os profissionais.
                </p>
            </div>
        `;

        return;
    }


    const mapaProfissionais = {};


    vinculos.forEach(function (vinculo) {

        const profissionalId =
            vinculo.profissional_id;


        if (!profissionalId) {
            return;
        }


        if (
            !mapaProfissionais[
                profissionalId
            ]
        ) {

            mapaProfissionais[
                profissionalId
            ] = new Set();
        }


        mapaProfissionais[
            profissionalId
        ].add(
            vinculo.servico_id
        );

    });


    const idsCandidatos =
        Object.entries(
            mapaProfissionais
        )
        .filter(function (entrada) {

            const servicos =
                entrada[1];

            return (
                servicos.size ===
                idsServicos.length
            );

        })
        .map(function (entrada) {

            return entrada[0];

        });


    let profissionaisCompativeis = [];


    if (idsCandidatos.length) {

        const {
            data: profissionaisDaBarbearia,
            error: erroProfissionaisDaBarbearia
        } =
            await egAgendaVisitante
                .rpc(
                    "listar_profissionais_publico",
                    {
                        p_barbearia_id:
                            obterBarbeariaId()
                    }
                );


        if (busca !== versaoBusca) return;
        if (erroProfissionaisDaBarbearia) {

            console.error(
                "Erro ao validar profissionais da barbearia:",
                erroProfissionaisDaBarbearia
            );

            listaProfissionais.innerHTML = `
                <div class="estado-carregando">
                    <p>
                        Não foi possível carregar
                        os profissionais.
                    </p>
                </div>
            `;

            return;
        }


        const idsPermitidos =
            new Set(
                idsCandidatos
            );


        profissionaisCompativeis =
            (
                profissionaisDaBarbearia ||
                []
            )
            .filter(function (
                profissional
            ) {

                return idsPermitidos.has(
                    profissional.id
                );

            });
    }


    listaProfissionais.innerHTML = "";


    if (
        profissionaisCompativeis.length === 0
    ) {

        avisarSelecaoIncompativel();
        return;
    }


    profissionaisCompativeis.forEach(
        function (profissional) {

            const card =
                document.createElement(
                    "article"
                );


            card.className =
                "card-profissional";


            card.innerHTML = `

                <div class="seletor-card">
                    +
                </div>

                <h3>
                    ${escaparHtml(profissional.nome)}
                </h3>

                <p>
                    Disponível para os serviços
                    selecionados.
                </p>

            `;


            card.addEventListener(
                "click",
                function () {

                    selecionarProfissional(
                        profissional,
                        card
                    );

                }
            );


            habilitarEscolha(card);
            listaProfissionais.appendChild(card);

        }
    );

}


function selecionarProfissional(
    profissional,
    card
) {

    document
        .querySelectorAll(
            ".card-profissional"
        )
        .forEach(function (item) {

            item.setAttribute("aria-pressed", "false");
            item.classList.remove(
                "selecionado"
            );

            const seletor =
                item.querySelector(
                    ".seletor-card"
                );

            if (seletor) {
                seletor.textContent = "+";
            }

        });


    limparAgendaDaSelecao();
    estadoAgendamento.profissional =
        profissional;
    card.setAttribute("aria-pressed", "true");


    card.classList.add(
        "selecionado"
    );


    card.querySelector(
        ".seletor-card"
    ).textContent = "✓";


    atualizarBotaoContinuar();

}

// =========================================================
// CALENDÁRIO
// =========================================================

function relogioLocal(fuso) {
    const partes = new Intl.DateTimeFormat("en-US", {
        timeZone: fuso, hourCycle: "h23", year: "numeric",
        month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"
    }).formatToParts(new Date());
    return Object.fromEntries(partes.map(p => [p.type, p.value]));
}

function hojeNaBarbearia() {
    const {year, month, day} = relogioLocal(timezoneDaBarbearia());
    return new Date(+year, +month - 1, +day);
}

let mesCalendario = new Date();

const tituloMes =
    document.querySelector("#titulo-mes");

const diasCalendario =
    document.querySelector("#dias-calendario");

const botaoMesAnterior =
    document.querySelector("#mes-anterior");

const botaoProximoMes =
    document.querySelector("#proximo-mes");


async function carregarCalendario() {
    const busca = ++versaoBusca;
    if (estadoAgendamento.etapa !== 3) return;
    limparAgendaDaSelecao();
    atualizarBotaoContinuar();

    if (!estadoAgendamento.profissional) {
        return;
    }


    diasCalendario.innerHTML = `
        <div class="estado-carregando">
            <div class="loader"></div>
            <p>Carregando agenda...</p>
        </div>
    `;


    const { data: horarios, error } =
        await egAgendaVisitante
            .rpc(
                "listar_horarios_profissional_publico",
                {
                    p_barbearia_id:
                        obterBarbeariaId(),
                    p_profissional_id:
                        estadoAgendamento.profissional.id,
                    p_dia_semana:
                        null
                }
            );


    if (busca !== versaoBusca) return;
    if (error) {

        console.error(
            "Erro ao carregar horários:",
            error
        );

        diasCalendario.innerHTML = `
            <p>
                Não foi possível carregar
                a agenda do profissional.
            </p>
        `;

        return;
    }


    const diasPermitidos =
        horarios.map(function (horario) {

            return Number(
                horario.dia_semana
            );

        });


    const ano =
        mesCalendario.getFullYear();

    const mes =
        mesCalendario.getMonth();

    const inicioMes =
        `${ano}-${String(
            mes + 1
        ).padStart(2, "0")}-01`;

    const ultimoDia =
        new Date(
            ano,
            mes + 1,
            0
        ).getDate();

    const fimMes =
        `${ano}-${String(
            mes + 1
        ).padStart(2, "0")}-${String(
            ultimoDia
        ).padStart(2, "0")}`;


    const {
        data: excecoes,
        error: erroExcecoes
    } =
        await egAgendaVisitante
            .rpc(
                "listar_excecoes_expediente_publico",
                {
                    p_barbearia_id:
                        obterBarbeariaId(),
                    p_profissional_id:
                        estadoAgendamento
                            .profissional.id,
                    p_data_inicio:
                        inicioMes,
                    p_data_fim:
                        fimMes
                }
            );


    if (busca !== versaoBusca) return;
    if (erroExcecoes) {

        console.error(
            "Erro ao carregar exceções do expediente:",
            erroExcecoes
        );

        diasCalendario.innerHTML = `
            <p>
                Não foi possível carregar
                a agenda do profissional.
            </p>
        `;

        return;
    }


    const excecoesPorData = {};

    (excecoes || []).forEach(
        function (excecao) {
            excecoesPorData[
                excecao.data
            ] = excecao;
        }
    );


    renderizarCalendario(
        diasPermitidos,
        excecoesPorData
    );

}


function renderizarCalendario(
    diasPermitidos,
    excecoesPorData = {}
) {

    diasCalendario.innerHTML = "";


    const ano =
        mesCalendario.getFullYear();

    const mes =
        mesCalendario.getMonth();


    const nomesMeses = [
        "Janeiro",
        "Fevereiro",
        "Março",
        "Abril",
        "Maio",
        "Junho",
        "Julho",
        "Agosto",
        "Setembro",
        "Outubro",
        "Novembro",
        "Dezembro"
    ];


    tituloMes.textContent =
        `${nomesMeses[mes]} ${ano}`;


    const primeiroDia =
        new Date(
            ano,
            mes,
            1
        ).getDay();


    const quantidadeDias =
        new Date(
            ano,
            mes + 1,
            0
        ).getDate();


    // espaços antes do primeiro dia
    for (
        let i = 0;
        i < primeiroDia;
        i++
    ) {

        const vazio =
            document.createElement("div");

        diasCalendario.appendChild(
            vazio
        );

    }


    const hoje = hojeNaBarbearia();

    hoje.setHours(
        0,
        0,
        0,
        0
    );


    for (
        let dia = 1;
        dia <= quantidadeDias;
        dia++
    ) {

        const data =
            new Date(
                ano,
                mes,
                dia
            );


        const numeroSemana =
            data.getDay();


        const botao =
            document.createElement(
                "button"
            );


        botao.type = "button";

        botao.className =
            "dia-calendario";

        botao.textContent = dia;
        botao.setAttribute("aria-label", formatarDataCompleta(data));
        botao.setAttribute("aria-pressed", "false");


        const dataPassada =
            data < hoje;


        const chaveData =
            `${ano}-${String(
                mes + 1
            ).padStart(2, "0")}-${String(
                dia
            ).padStart(2, "0")}`;

        const excecao =
            excecoesPorData[
                chaveData
            ] || null;

        const fechadoPorExcecao =
            excecao?.tipo ===
            "fechado";

        const horarioEspecial =
            excecao?.tipo ===
            "horario_especial";

        const profissionalAtende =
            horarioEspecial ||
            (
                diasPermitidos.includes(
                    numeroSemana
                ) &&
                !fechadoPorExcecao
            );


        if (
            dataPassada ||
            !profissionalAtende
        ) {

            botao.classList.add(
                "indisponivel"
            );

            botao.disabled = true;

        } else {

            botao.addEventListener(
                "click",
                function () {

                    selecionarData(
                        data,
                        botao
                    );

                }
            );

        }


        if (
            estadoAgendamento.data
        ) {

            const selecionada =
                new Date(
                    estadoAgendamento.data
                );


            if (
                selecionada.getFullYear()
                    === data.getFullYear()
                &&
                selecionada.getMonth()
                    === data.getMonth()
                &&
                selecionada.getDate()
                    === data.getDate()
            ) {

                botao.classList.add(
                    "selecionado"
                );

            }

        }


        diasCalendario.appendChild(
            botao
        );

    }

}


function selecionarData(
    data,
    botao
) {

    document
        .querySelectorAll(
            ".dia-calendario"
        )
        .forEach(function (dia) {

            dia.setAttribute("aria-pressed", "false");
            dia.classList.remove(
                "selecionado"
            );

        });


    botao.classList.add(
        "selecionado"
    );


    botao.setAttribute("aria-pressed", "true");
    estadoAgendamento.data =
        data;


    // mudou a data:
    // horário antigo deixa de valer
    estadoAgendamento.horario =
        null;


    atualizarBotaoContinuar();

}


botaoMesAnterior.addEventListener(
    "click",
    async function () {

        mesCalendario =
            new Date(
                mesCalendario.getFullYear(),
                mesCalendario.getMonth() - 1,
                1
            );


        await carregarCalendario();

    }
);


botaoProximoMes.addEventListener(
    "click",
    async function () {

        mesCalendario =
            new Date(
                mesCalendario.getFullYear(),
                mesCalendario.getMonth() + 1,
                1
            );


        await carregarCalendario();

    }
);

// =========================================================
// HORÁRIOS DISPONÍVEIS
// =========================================================

const listaHorarios =
    document.querySelector("#lista-horarios");

const dataHorarios =
    document.querySelector("#data-horarios");


function calcularDuracaoTotal() {

    return estadoAgendamento.servicos.reduce(
        function (total, servico) {

            return total +
                Number(servico.duracao_minutos);

        },
        0
    );

}


function minutosParaHorario(totalMinutos) {

    const horas =
        Math.floor(totalMinutos / 60);

    const minutos =
        totalMinutos % 60;


    return (
        String(horas).padStart(2, "0")
        +
        ":"
        +
        String(minutos).padStart(2, "0")
    );

}


function horarioParaMinutos(horario) {

    const partes =
        horario.split(":");


    const horas =
        Number(partes[0]);

    const minutos =
        Number(partes[1]);


    return (
        horas * 60 +
        minutos
    );

}


function formatarDataCompleta(data) {

    return data.toLocaleDateString(
        "pt-BR",
        {
            weekday: "long",
            day: "2-digit",
            month: "long"
        }
    );

}


// A reserva e a troca de horário usam o mesmo expediente e a mesma regra de sobreposição.
async function consultarHorariosLivres(profissional, data, duracao, reserva = null) {
    const dia = data.getDate();
    const mes = data.getMonth() + 1;
    const ano = data.getFullYear();
    const chave = [ano, String(mes).padStart(2, "0"), String(dia).padStart(2, "0")].join("-");
    const parametros = { p_barbearia_id: obterBarbeariaId(), p_profissional_id: profissional };
    const fuso = reserva?.barbearia?.timezone || timezoneDaBarbearia();
    const instante = m => converterParaUtcNoFusoDaBarbearia(
        ano, mes, dia, Math.floor(m / 60), m % 60, fuso
    );
    async function consultar(nome, args) {
        const { data, error } = await egAgendaVisitante.rpc(nome, args);
        if (error || !Array.isArray(data)) throw new Error("Agenda indisponível");
        return data;
    }
    if (!profissional || !Number.isFinite(duracao) || duracao <= 0) throw new Error("Dados incompletos");
    const [excecao] = await consultar("listar_excecoes_expediente_publico", {
        ...parametros, p_data_inicio: chave, p_data_fim: chave
    });
    if (excecao?.tipo === "fechado") return [];
    const turnos = excecao?.tipo === "horario_especial" ? [excecao] :
        await consultar("listar_horarios_profissional_publico", {
            ...parametros, p_dia_semana: data.getDay()
        });
    if (!turnos.length) return [];

    const ocupacoes = await consultar("ocupacoes_agenda", {
        p_profissional_id: profissional,
        p_inicio_dia: instante(0).toISOString(),
        p_fim_dia: instante(1439).toISOString()
    });
    const intervalos = ocupacoes.map(o => [Date.parse(o.inicio), Date.parse(o.fim)]);
    const atual = Date.parse(reserva?.inicio);
    if (reserva) {
        // Retira apenas um intervalo igual ao da própria reserva, mantendo bloqueios simultâneos.
        const i = intervalos.findIndex(([a,b]) => a === atual && b === Date.parse(reserva.fim));
        if (i >= 0) intervalos.splice(i, 1);
    }
    const livres = new Set();
    for (const turno of turnos) {
        const limite = horarioParaMinutos(turno.hora_fim);
        for (let m = horarioParaMinutos(turno.hora_inicio); m + duracao <= limite; m += 15) {
            const inicio = instante(m).getTime();
            const fim = inicio + duracao * 60000;
            if (inicio > Date.now() && inicio !== atual &&
                !intervalos.some(([a,b]) => inicio < b && fim > a)) {
                livres.add(minutosParaHorario(m));
            }
        }
    }
    return [...livres].sort();
}

async function carregarHorariosDisponiveis() {
    const busca = ++versaoBusca;
    const {profissional, data} = estadoAgendamento;
    if (!profissional || !data) return;
    listaHorarios.innerHTML = '<div class="estado-carregando" role="status">Buscando horários disponíveis...</div>';
    dataHorarios.textContent = formatarDataCompleta(data);
    try {
        const livres = await consultarHorariosLivres(profissional.id, data, calcularDuracaoTotal());
        if (busca === versaoBusca) renderizarHorarios(livres);
    } catch {
        if (busca !== versaoBusca) return;
        listaHorarios.innerHTML = '<div class="estado-carregando" role="alert">Não foi possível consultar os horários. <button type="button" class="horario">Tentar novamente</button></div>';
        listaHorarios.querySelector("button").onclick = carregarHorariosDisponiveis;
    }
}

function criarDataComHorario(data, minutos) {
    return converterParaUtcNoFusoDaBarbearia(
        data.getFullYear(), data.getMonth() + 1, data.getDate(),
        Math.floor(minutos / 60), minutos % 60, timezoneDaBarbearia()
    );
}

function horarioExpirado(inicio) {
    if (inicio.getTime() > Date.now()) return false;
    estadoAgendamento.horario = null;
    mostrarEtapa(4);
    atualizarBotaoContinuar();
    carregarHorariosDisponiveis();
    alert("Esse horário já passou. Escolha outro horário ou volte para mudar a data.");
    return true;
}

function selecionarHorario(horario, botao) {
    const [h, m] = horario.split(":").map(Number);
    if (horarioExpirado(criarDataComHorario(estadoAgendamento.data, h * 60 + m))) return;

    estadoAgendamento.horario = horario;

    listaHorarios
        .querySelectorAll(".horario")
        .forEach(function (item) {
            item.setAttribute("aria-pressed", "false");
            item.classList.remove("selecionado");
        });

    botao.setAttribute("aria-pressed", "true");
    botao.classList.add("selecionado");

    atualizarBotaoContinuar();
}

function renderizarHorarios(horarios) {

    listaHorarios.innerHTML = "";

    if (!horarios || horarios.length === 0) {

        listaHorarios.innerHTML = `
            <div class="estado-carregando">
                <p>
                    Nenhum horário disponível
                    para os serviços escolhidos. Volte para escolher outra data.
                </p>
            </div>
        `;

        return;
    }

    horarios.forEach(function (horario) {

        const botao = document.createElement("button");

        botao.type = "button";
        botao.className = "horario";
        botao.setAttribute("aria-pressed", "false");
        botao.textContent = horario;

        botao.addEventListener("click", function () {

            selecionarHorario(
                horario,
                botao
            );

        });

        listaHorarios.appendChild(botao);

    });

}

function mostrarErroPaginaPublica(
    titulo,
    mensagem
) {

    const conteudo =
        document.querySelector(
            ".conteudo-agendamento"
        );

    const rodape =
        document.querySelector(
            "#rodape-agendamento"
        );

    const progresso =
        document.querySelector(
            ".progresso"
        );


    if (progresso) {
        progresso.style.display = "none";
    }


    if (rodape) {
        rodape.style.display = "none";
    }


    if (conteudo) {

        conteudo.innerHTML = `
            <section
                class="etapa ativa"
                style="
                    display: block;
                    text-align: center;
                    padding: 48px 20px;
                "
            >
                <div class="cabecalho-etapa">

                    <span class="etiqueta">
                        AGENDAMENTO ONLINE
                    </span>

                    <h1>
                        ${escaparHtml(titulo)}
                    </h1>

                    <p>
                        ${escaparHtml(mensagem)}
                    </p>

                </div>
            </section>
        `;
    }


    document.title =
        "Agendamento Online";
}



// =========================================================
// MEU AGENDAMENTO
// =========================================================

const botaoMeuAgendamento =
    document.querySelector("#botao-meu-agendamento");

const modalMeuAgendamento =
    document.querySelector("#modal-meu-agendamento");

const fecharMeuAgendamento =
    document.querySelector("#fechar-meu-agendamento");

const conteudoMeuAgendamento =
    document.querySelector("#conteudo-meu-agendamento");

const mensagemMeuAgendamento =
    document.querySelector("#mensagem-meu-agendamento");

let agendamentoClienteAtual = null;


function chaveTokenAgendamentoCliente() {

    const identificador =
        barbeariaPublica?.id ||
        barbeariaPublica?.slug ||
        "barbearia";

    return `token_agendamento_cliente:${identificador}`;
}


// A aba mantém o acesso à última reserva mesmo se o navegador recusar a gravação.
const acessoTemporario = new Map();

function salvarTokenAgendamentoCliente(token) {
    if (!token) return false;
    const chave = chaveTokenAgendamentoCliente();
    acessoTemporario.set(chave, String(token));
    try {
        localStorage.setItem(chave, String(token));
        // Mantenha o acesso desta aba se outra aba fizer uma nova reserva.
        localStorage.removeItem("token_agendamento_cliente");
        return true;
    } catch {
        return false;
    }
}

function obterTokenAgendamentoCliente() {
    const chave = chaveTokenAgendamentoCliente();
    if (acessoTemporario.has(chave)) return acessoTemporario.get(chave);
    try {
        const atual = localStorage.getItem(chave);
        if (atual) return atual;
        const legado = localStorage.getItem("token_agendamento_cliente");
        if (legado) salvarTokenAgendamentoCliente(legado);
        return legado;
    } catch {
        return null;
    }
}

function removerTokenAgendamentoCliente(token) {
    const chave = chaveTokenAgendamentoCliente();
    acessoTemporario.delete(chave);
    try {
        if (localStorage.getItem(chave) === token) localStorage.removeItem(chave);
    } catch {
        // O navegador pode impedir o acesso ao armazenamento.
    }
}


function formatarDataHoraAgendamento(valor) {

    if (!valor) {
        return "—";
    }

    const timezone =
        agendamentoClienteAtual?.barbearia?.timezone ||
        barbeariaPublica?.timezone ||
        "America/Sao_Paulo";

    return new Intl.DateTimeFormat(
        "pt-BR",
        {
            timeZone: timezone,
            dateStyle: "full",
            timeStyle: "short"
        }
    ).format(new Date(valor));
}


function formatarMoedaAgendamento(valor) {
    return new Intl.NumberFormat(
        "pt-BR",
        {
            style: "currency",
            currency: "BRL"
        }
    ).format(Number(valor || 0));
}


function mensagemSeguraRpc(erro, fallback) {

    const texto = String(
        erro?.message || ""
    );

    // Nunca expõe ao cliente o estado interno da assinatura,
    // cobrança ou mensagens técnicas do banco.
    if (texto.includes("ASSINATURA_INATIVA")) {
        return "Agendamentos temporariamente indisponíveis.";
    }

    const mensagensPermitidas = [
        "Agendamento não encontrado",
        "Este agendamento já foi cancelado",
        "Não é possível cancelar um agendamento concluído",
        "Não é possível cancelar um agendamento que já começou ou passou",
        "Não é possível reagendar um agendamento cancelado",
        "Não é possível reagendar um agendamento concluído",
        "Não é possível reagendar um agendamento que já começou ou passou",
        "Não é possível reagendar para o passado",
        "O profissional não atende nesta data",
        "O profissional não trabalha nesta data",
        "O horário escolhido está fora do horário especial desta data",
        "O horário escolhido está fora do expediente do profissional",
        "Este horário acabou de ser ocupado. Escolha outro horário.",
        "Este horário não está mais disponível"
    ];

    const encontrada =
        mensagensPermitidas.find(
            function (mensagem) {
                return texto.includes(mensagem);
            }
        );

    return encontrada || fallback;
}


function abrirModalMeuAgendamento() {

    if (!modalMeuAgendamento) {
        return;
    }

    modalMeuAgendamento.hidden = false;
    document.querySelector(".app-agendamento").inert = true;
    document.querySelector(".rodape-privacidade-publica")?.setAttribute("inert", "");
    mensagemMeuAgendamento.setAttribute("role", "status");
    fecharMeuAgendamento.focus({preventScroll: true});
    document.body.classList.add("modal-aberto");
}


function fecharModalMeuAgendamento() {

    if (!modalMeuAgendamento) {
        return;
    }

    versaoModal++;
    modalMeuAgendamento.hidden = true;
    document.querySelector(".app-agendamento").inert = false;
    document.querySelector(".rodape-privacidade-publica")?.removeAttribute("inert");
    botaoMeuAgendamento.focus({preventScroll: true});
    document.body.classList.remove("modal-aberto");
}


function renderizarSemAgendamentoSalvo() {

    agendamentoClienteAtual = null;

    mensagemMeuAgendamento.textContent =
        "Não encontramos um agendamento salvo neste navegador.";

    conteudoMeuAgendamento.innerHTML = `
        <div class="meu-agendamento-aviso">
            O acesso ao seu agendamento fica salvo no navegador
            em que a reserva foi realizada.
        </div>
        <div class="meu-agendamento-acoes">
            <button
                type="button"
                class="meu-agendamento-voltar"
                data-fechar-meu-agendamento
            >
                Voltar ao agendamento
            </button>
        </div>
    `;
}


function renderizarAgendamentoCliente(agendamento) {

    agendamentoClienteAtual = agendamento;
    modalMeuAgendamento.querySelector("section").scrollTop = 0;

    const servicos =
        Array.isArray(agendamento.servicos)
            ? agendamento.servicos
            : [];

    const nomesServicos =
        servicos
            .map(function (servico) {
                return servico.nome;
            })
            .filter(Boolean)
            .join(", ") || "—";

    const status =
        String(agendamento.status || "");

    const podeGerenciar =
        ["agendado", "confirmado"].includes(status) && !!tokenEmExibicao &&
        new Date(agendamento.inicio).getTime() > Date.now();

    mensagemMeuAgendamento.textContent =
        podeGerenciar
            ? "Aqui você pode consultar, reagendar ou cancelar seu horário."
            : "Confira os dados do seu agendamento.";

    conteudoMeuAgendamento.innerHTML = `
        <div class="meu-agendamento-resumo">
            <div class="meu-agendamento-item">
                <small>Barbearia</small>
                <strong>${escaparHtml(agendamento.barbearia?.nome || "—")}</strong>
            </div>
            <div class="meu-agendamento-item">
                <small>Profissional</small>
                <strong>${escaparHtml(agendamento.profissional?.nome || "—")}</strong>
            </div>
            <div class="meu-agendamento-item">
                <small>Data e horário da loja</small>
                <strong>${escaparHtml(new Intl.DateTimeFormat("pt-BR", {
                timeZone: fusoReagendamento(), dateStyle: "full"
            }).format(new Date(agendamento.inicio)))}<br>${escaparHtml(horaLocal(agendamento.inicio))} – ${escaparHtml(horaLocal(agendamento.fim))}</strong>
            </div>
            <div class="meu-agendamento-item">
                <small>Serviços</small>
                <strong>${escaparHtml(nomesServicos)}</strong>
            </div>
            <div class="meu-agendamento-item">
                <small>Valor</small>
                <strong>${escaparHtml(formatarMoedaAgendamento(agendamento.valor_total))}</strong>
            </div>
            <div class="meu-agendamento-item">
                <small>Status</small>
                <strong>${escaparHtml(status ? status[0].toUpperCase() + status.slice(1).replaceAll("_", " ") : "—")}</strong>
            </div>
        </div>

        ${podeGerenciar ? `
            <div class="meu-agendamento-acoes">
                <button
                    id="acao-reagendar-cliente"
                    type="button"
                    class="meu-agendamento-reagendar"
                >
                    Reagendar
                </button>

                <button
                    id="acao-cancelar-cliente"
                    type="button"
                    class="meu-agendamento-cancelar"
                >
                    Cancelar agendamento
                </button>
            </div>
        ` : `
            <div class="meu-agendamento-aviso">
                Este agendamento não pode mais ser alterado pelo cliente.
            </div>
        `}
    `;

    const botaoReagendar =
        document.querySelector(
            "#acao-reagendar-cliente"
        );

    const botaoCancelar =
        document.querySelector(
            "#acao-cancelar-cliente"
        );

    if (botaoReagendar) {
        botaoReagendar.addEventListener(
            "click",
            renderizarFormularioReagendamento
        );
    }

    if (botaoCancelar) {
        botaoCancelar.addEventListener(
            "click",
            cancelarAgendamentoCliente
        );
    }
}


let versaoModal = 0;
let tokenEmExibicao = null;
let alterandoReserva = false;

function fusoReagendamento() {
    return agendamentoClienteAtual?.barbearia?.timezone || timezoneDaBarbearia();
}

function horaLocal(valor) {
    return valor ? new Intl.DateTimeFormat("pt-BR", {
        timeZone: fusoReagendamento(), timeStyle: "short"
    }).format(new Date(valor)) : "—";
}

function mostrarComprovante(dados, inicio, salvo) {
    versaoModal++;
    tokenEmExibicao = dados.token_cliente || null;
    abrirModalMeuAgendamento();
    const { servicos, profissional } = estadoAgendamento;
    renderizarAgendamentoCliente({
        agendamento_id: dados.agendamento_id, barbearia: barbeariaPublica, profissional, servicos,
        inicio: dados.inicio || inicio.toISOString(),
        fim: dados.fim || new Date(inicio.getTime() + calcularDuracaoTotal() * 60000).toISOString(),
        status: dados.status || "agendado",
        valor_total: dados.valor_total ?? servicos.reduce((total,s) => total + Number(s.preco), 0)
    });
    document.querySelector("#titulo-meu-agendamento").textContent = "Agendamento confirmado";
    mensagemMeuAgendamento.textContent = salvo
        ? "Você pode consultar a última reserva em Meu agendamento neste navegador."
        : tokenEmExibicao ? "Acesso disponível apenas nesta aba. Guarde os dados antes de fechar."
        : "Guarde os dados. Para fazer alterações, fale com o estabelecimento.";
}

function avisoConsulta(texto, token) {
    mensagemMeuAgendamento.textContent = texto;
    conteudoMeuAgendamento.innerHTML = '<div class="meu-agendamento-acoes"><button type="button" class="meu-agendamento-voltar">Consultar novamente</button></div>';
    conteudoMeuAgendamento.querySelector("button").onclick = () => carregarMeuAgendamento(token);
}

async function carregarMeuAgendamento(token = obterTokenAgendamentoCliente(), aviso = "") {
    const versao = ++versaoModal;
    abrirModalMeuAgendamento();
    document.querySelector("#titulo-meu-agendamento").textContent = "Gerencie seu horário";
    tokenEmExibicao = token;
    agendamentoClienteAtual = null;
    if (!token) return renderizarSemAgendamentoSalvo();
    mensagemMeuAgendamento.textContent = "Buscando seu agendamento...";
    conteudoMeuAgendamento.replaceChildren();
    try {
        const { data, error } = await egAgendaVisitante.rpc("obter_agendamento_cliente_publico", {
            p_barbearia_id: obterBarbeariaId(), p_token_cliente: token
        });
        if (versao !== versaoModal) return;
        if (error) throw error;
        if (!data) {
            removerTokenAgendamentoCliente(token);
            renderizarSemAgendamentoSalvo();
            return;
        }
        renderizarAgendamentoCliente(data);
        if (aviso) mensagemMeuAgendamento.textContent = aviso;
    } catch {
        if (versao === versaoModal) avisoConsulta(aviso || "Não foi possível consultar a reserva.", token);
    }
}

function cancelarAgendamentoCliente() {
    const atual = agendamentoClienteAtual;
    if (!atual || alterandoReserva) return;
    if (window.confirm("Cancelar a reserva de " + formatarDataHoraAgendamento(atual.inicio) +
        " com " + atual.profissional.nome + "?")) alterarReserva(atual, null);
}

// Nunca releia o token global ao confirmar. Outra aba pode ter criado outra reserva.
async function alterarReserva(atual, novoInicio) {
    const token = tokenEmExibicao;
    if (alterandoReserva || !token || atual !== agendamentoClienteAtual) return;
    const versao = ++versaoModal;
    alterandoReserva = true;
    botaoMeuAgendamento.disabled = true;
    const params = { p_barbearia_id: obterBarbeariaId(), p_token_cliente: token };
    mensagemMeuAgendamento.textContent = novoInicio ? "Verificando o novo horário..." : "Cancelando sua reserva...";
    conteudoMeuAgendamento.replaceChildren();
    modalMeuAgendamento.querySelector("section").scrollTop = 0;
    try {
        if (novoInicio) params.p_novo_inicio = novoInicio.toISOString();
        const { data, error } = await egAgendaVisitante.rpc(novoInicio
            ? "reagendar_agendamento_cliente_publico" : "cancelar_agendamento_cliente_publico", params);
        if (versao !== versaoModal) return;
        if (error?.message && mensagemSeguraRpc(error, "")) {
            const motivo = mensagemSeguraRpc(error, "");
            if (novoInicio && /ocupado|disponível|expediente|especial|passado/.test(motivo)) {
                renderizarFormularioReagendamento(novoInicio, motivo);
            } else {
                await carregarMeuAgendamento(token, motivo);
            }
            return;
        }
        if (error || !data?.sucesso || data.agendamento_id !== atual.agendamento_id) throw new Error();
        const sucesso = novoInicio ? "Agendamento reagendado com sucesso." : "Agendamento cancelado com sucesso.";
        document.querySelector("#titulo-meu-agendamento").textContent = novoInicio ? "Horário alterado" : "Reserva cancelada";
        renderizarAgendamentoCliente({ ...atual, ...data });
        mensagemMeuAgendamento.textContent = sucesso;
    } catch {
        if (versao === versaoModal) avisoConsulta("Não recebemos a confirmação. Confira a reserva antes de tentar de novo.", token);
    } finally {
        alterandoReserva = false;
        botaoMeuAgendamento.disabled = false;
    }
}

function diaDaLoja(instante) {
    const partes = new Intl.DateTimeFormat("en-US", {
        timeZone: fusoReagendamento(), year: "numeric", month: "2-digit", day: "2-digit"
    }).formatToParts(new Date(instante));
    const p = Object.fromEntries(partes.map(x => [x.type, x.value]));
    return [p.year, p.month, p.day].join("-");
}

function renderizarFormularioReagendamento(instante, aviso = "") {
    const atual = agendamentoClienteAtual;
    if (!atual) return;
    const versao = ++versaoModal;
    const hoje = diaDaLoja(Date.now());
    const duracao = atual.servicos.reduce((s, item) => s + Number(item.duracao_minutos), 0);
    const titulo = document.querySelector("#titulo-meu-agendamento");
    titulo.textContent = "Reagendar";
    mensagemMeuAgendamento.textContent = aviso || "Seu horário atual fica reservado até a confirmação da troca.";
    conteudoMeuAgendamento.innerHTML = `
        <div class="meu-agendamento-item reserva-atual">
            <small>Horário atual · ${escaparHtml(atual.profissional.nome)} · ${formatarDuracao(duracao)}</small>
            <strong>${escaparHtml(formatarDataHoraAgendamento(atual.inicio))}</strong>
        </div>
        <label class="meu-agendamento-campo">Nova data
            <input type="date" id="nova-data-cliente" required min="${hoje}">
        </label>
        <p id="aviso-horarios-cliente" role="status"></p>
        <div id="opcoes-cliente" role="group" aria-label="Horários disponíveis"></div>
        <p id="novo-intervalo-cliente" role="status"></p>
        <div class="meu-agendamento-acoes">
            <button type="button" class="meu-agendamento-reagendar" id="confirmar-reagendamento-cliente" disabled>Confirmar reagendamento</button>
            <button type="button" class="meu-agendamento-voltar" id="voltar-reagendamento-cliente">Voltar</button>
        </div>`;
    const campo = document.querySelector("#nova-data-cliente");
    const lista = document.querySelector("#opcoes-cliente");
    const info = document.querySelector("#aviso-horarios-cliente");
    const intervalo = document.querySelector("#novo-intervalo-cliente");
    const confirmar = document.querySelector("#confirmar-reagendamento-cliente");
    campo.value = diaDaLoja(instante instanceof Date ? instante : atual.inicio);
    let busca = 0;
    let escolha = null;
    async function listar() {
        const pedido = ++busca;
        escolha = null;
        confirmar.disabled = true;
        lista.replaceChildren();
        intervalo.textContent = "";
        const chave = campo.value;
        if (!campo.validity.valid || chave < diaDaLoja(Date.now()) || !/^\d{4}-\d{2}-\d{2}$/.test(chave)) {
            info.textContent = "Escolha uma data a partir de hoje.";
            return;
        }
        const [ano, mes, dia] = chave.split("-").map(Number);
        info.textContent = "Buscando horários...";
        const vigente = () => versao === versaoModal && pedido === busca && campo.value === chave;
        try {
            const livres = await consultarHorariosLivres(atual.profissional.id,
                new Date(ano, mes - 1, dia, 12), duracao, atual);
            if (!vigente()) return;
            const dataExtenso = formatarDataCompleta(new Date(ano, mes - 1, dia, 12));
            info.textContent = livres.length ? "Horários livres · " + dataExtenso + " de " + ano + " (hora da loja)" :
                "Sem outros horários livres para esses serviços. Escolha outra data.";
            for (const hora of livres) {
                const botao = document.createElement("button");
                botao.type = "button";
                botao.textContent = hora;
                botao.setAttribute("aria-pressed", "false");
                botao.onclick = () => {
                    if (!vigente()) return;
                    const [h,m] = hora.split(":").map(Number);
                    const inicio = converterParaUtcNoFusoDaBarbearia(ano, mes, dia, h, m, fusoReagendamento());
                    if (inicio.getTime() <= Date.now()) return listar();
                    lista.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
                    botao.setAttribute("aria-pressed", "true");
                    escolha = {inicio, chave};
                    intervalo.textContent = "Novo horário · " + formatarDataHoraAgendamento(inicio) +
                        " – " + horaLocal(inicio.getTime() + duracao * 60000);
                    confirmar.disabled = false;
                };
                lista.appendChild(botao);
            }
        } catch {
            if (!vigente()) return;
            info.textContent = "Não foi possível buscar os horários.";
            const tentar = document.createElement("button");
            tentar.type = "button";
            tentar.textContent = "Tentar novamente";
            tentar.onclick = listar;
            lista.appendChild(tentar);
        }
    }
    campo.oninput = listar;
    confirmar.onclick = () => {
        if (versao !== versaoModal) return;
        if (!escolha || escolha.chave !== campo.value || escolha.inicio.getTime() <= Date.now()) return listar();
        alterarReserva(atual, escolha.inicio);
    };
    document.querySelector("#voltar-reagendamento-cliente").onclick = () => {
        versaoModal++;
        titulo.textContent = "Gerencie seu horário";
        renderizarAgendamentoCliente(atual);
        document.querySelector("#acao-reagendar-cliente")?.focus({preventScroll: true});
    };
    modalMeuAgendamento.querySelector("section").scrollTop = 0;
    titulo.tabIndex = -1;
    titulo.focus({preventScroll: true});
    listar();
}

if (botaoMeuAgendamento) {
    botaoMeuAgendamento.addEventListener(
        "click",
        () => carregarMeuAgendamento()
    );
}


if (fecharMeuAgendamento) {
    fecharMeuAgendamento.addEventListener(
        "click",
        fecharModalMeuAgendamento
    );
}


if (modalMeuAgendamento) {
    modalMeuAgendamento.addEventListener(
        "click",
        function (evento) {
            if (
                evento.target.matches(
                    "[data-fechar-meu-agendamento]"
                )
            ) {
                fecharModalMeuAgendamento();
            }
        }
    );
}


document.addEventListener(
    "keydown",
    function (evento) {
        if (
            evento.key === "Escape" &&
            modalMeuAgendamento &&
            !modalMeuAgendamento.hidden
        ) {
            fecharModalMeuAgendamento();
        }
    }
);


async function iniciarAgendamentoPublico() {

    try {

        await carregarBarbeariaPublica();

        await carregarServicos();

        mostrarEtapa(1);

    } catch (erro) {

        console.error(
            "Erro ao iniciar agendamento público:",
            erro
        );


        if (
            erro?.message ===
            "LINK_PUBLICO_SEM_BARBEARIA"
        ) {

            mostrarErroPaginaPublica(
                "Link de agendamento incompleto.",
                "Use o link oficial enviado pela barbearia para acessar os horários disponíveis."
            );

            return;
        }


        if (
            erro?.message ===
            "BARBEARIA_PUBLICA_NAO_ENCONTRADA"
        ) {

            mostrarErroPaginaPublica(
                "Barbearia não encontrada.",
                "Este link pode estar incorreto, desativado ou não estar mais disponível."
            );

            return;
        }


        mostrarErroPaginaPublica(
            "Não foi possível abrir o agendamento.",
            "Tente novamente em alguns instantes ou solicite um novo link à barbearia."
        );
    }
}


iniciarAgendamentoPublico();
// Levar apenas a identificação pública do estabelecimento às páginas legais.
function atualizarLinksLegais() {
    const params = new URLSearchParams(location.search);
    const slug = params.get("barbearia") || params.get("slug");
    if (!slug) return;
    document.querySelectorAll('a[href="politica-privacidade.html"], a[href="termos-de-uso.html"]')
        .forEach(link => {
            const url = new URL(link.href);
            url.searchParams.set("barbearia", slug);
            link.href = url.href;
        });
}
if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", atualizarLinksLegais);
} else {
    atualizarLinksLegais();
}
