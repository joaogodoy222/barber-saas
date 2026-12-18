// ============================================================
// PLANOS E ASSINATURA DO EASYGEND
// ============================================================

(function () {
    "use strict";

    

    // =========================================================
    // SEGURANÇA DE SAÍDA HTML
    // =========================================================
    function escaparHtml(valor) {
        return String(valor ?? "")
            .replaceAll("&", "&amp;")
            .replaceAll("<", "&lt;")
            .replaceAll(">", "&gt;")
            .replaceAll('"', "&quot;")
            .replaceAll("'", "&#039;");
    }

    let assinaturaAtual = null;
    let planosDisponiveis = [];
    let permissoesAtual = null;
    let leitura = null;
    let operacao = null;
    let redirecionando = false;
    let processado = false;
    let planoConfirmado = null;

    function contextoAdmin() {
        const c = window.contextoSaaS?.obter?.();
        return c?.papel === "admin" && c.usuario?.id && c.barbearia?.id ? c : null;
    }

    function pendenciaAnterior() {
        return !!assinaturaAtual?.plano_pendente_id && assinaturaAtual.troca_pendente_tipo === "upgrade" &&
            !assinaturaAtual.troca_efetiva_em && !assinaturaAtual.em_teste && assinaturaAtual.status === "ativa";
    }

    function emRetorno() {
        return new URL(location.href).searchParams.get("pagamento") === "retorno";
    }

    function avisar(texto, acao, rotulo="Verificar pagamento") {
        const aviso = obterElemento("mensagem-planos-admin");
        if (!aviso) return;
        const card = obterElemento("planos-status-atual");
        if (card && card.previousElementSibling !== aviso) card.before(aviso);
        aviso.style.cssText = "font-size:14px;line-height:1.5;margin:0 0 16px;overflow-wrap:anywhere";
        aviso.hidden = !texto;
        aviso.textContent = texto;
        if (acao) {
            const botao = document.createElement("button");
            botao.type = "button";
            botao.className = "botao-secundario-admin";
            botao.style.cssText = "display:block;margin-top:10px";
            botao.textContent = rotulo;
            botao.addEventListener("click", acao);
            aviso.appendChild(botao);
        }
    }

    function atualizarBotoes() {
        const suspender = !!operacao || redirecionando || emRetorno() || !!leitura;
        document.querySelectorAll("#lista-planos-admin button, #botao-cancelar-assinatura").forEach(b => {
            if (suspender && !b.disabled) {
                b.dataset.egAguarde = "1";
                b.disabled = true;
            } else if (!suspender && b.dataset.egAguarde) {
                delete b.dataset.egAguarde;
                b.disabled = false;
            }
        });
    }

    async function executarUmaVez(acao) {
        const c = contextoAdmin();
        if (!c || operacao || redirecionando) return;
        const id = Symbol();
        operacao = id;
        atualizarBotoes();
        try {
            await acao(c);
        } catch (erro) {
            if (c === contextoAdmin() && !emRetorno() && ["CONTRATO_VIGENTE","CONTRATO_PENDENTE","TROCA_PENDENTE","LIMITE_EXCEDIDO"].includes(erro?.message)) {
                avisar(erro.message === "LIMITE_EXCEDIDO" ? "O uso atual ultrapassa os limites do plano." :
                    "Há uma assinatura ou troca em andamento. Confira a situação no Mercado Pago antes de repetir.", atualizarStatus, "Atualizar assinatura");
                return;
            }
            if (c === contextoAdmin() && erro?.message === "RENOVACAO_PROXIMA") {
                avisar("A renovação está muito próxima. A troca não foi agendada. Solicite novamente depois que a cobrança atual for confirmada.", atualizarStatus, "Atualizar assinatura");
                return;
            }
            if (c === contextoAdmin() && erro?.message === "CONFERIR_PRECO") {
                avisar("O preço ou o plano mudou. Atualize os dados e confira o valor antes de confirmar.", atualizarStatus, "Atualizar assinatura");
                return;
            }
            if (c === contextoAdmin() && erro?.message === "CONFERIR_CANCELAMENTO") {
                avisar("O Mercado Pago cancelou a renovação. Falta atualizar a assinatura no EasyGend. Não repita o pedido.", atualizarStatus, "Atualizar assinatura");
                return;
            }
            if (c === contextoAdmin()) {
                if (emRetorno()) avisar("A confirmação ainda não está disponível. Consulte novamente antes de pagar.", confirmarRetornoMercadoPago);
                else avisar("Não foi possível confirmar a operação. Atualize a assinatura e confira o Mercado Pago antes de repetir.", atualizarStatus, "Atualizar assinatura");
            }
        } finally {
            if (operacao === id) {
                operacao = null;
                atualizarBotoes();
            }
        }
    }

    async function chamar(c, nome, plano, extras = {}) {
        const { data, error } = await supabaseV2.auth.getSession();
        const sessao = data?.session;
        if (error || !sessao?.access_token || sessao.user?.id !== c.usuario.id || c !== contextoAdmin()) throw Error();
        const corpo = {...extras, barbearia_id:c.barbearia.id};
        if (plano) corpo.plano_codigo = plano.codigo;
        const controle = new AbortController();
        const limite = setTimeout(()=>controle.abort(), 30000);
        try {
            const base = typeof SUPABASE_URL === "string" ? SUPABASE_URL : "https://acmhagdtakcrtghfcfsa.supabase.co";
            const resposta = await fetch(new URL("/functions/v1/"+nome, base).href, {
                method:"POST", redirect:"error", signal:controle.signal,
                headers:{"Content-Type":"application/json", Authorization:"Bearer "+sessao.access_token},
                body:JSON.stringify(corpo)
            });
            const r = await resposta.json();
            if (c === contextoAdmin() && ["CONTRATO_VIGENTE","CONTRATO_PENDENTE","TROCA_PENDENTE","LIMITE_EXCEDIDO"].includes(r?.codigo)) {
                throw new Error(r.codigo);
            }
            if (c === contextoAdmin() && r?.codigo === "RENOVACAO_PROXIMA") throw new Error("RENOVACAO_PROXIMA");
            if (c === contextoAdmin() && r?.codigo === "CONFERIR_PRECO") throw new Error("CONFERIR_PRECO");
            if (c === contextoAdmin() && r?.codigo === "MP_CANCELADO_SINCRONIZACAO_PENDENTE") {
                throw new Error("CONFERIR_CANCELAMENTO");
            }
            if (c !== contextoAdmin() || !resposta.ok || !r || typeof r !== "object" ||
                Array.isArray(r) || !Object.keys(r).length || r.erro || r.error ||
                r.success === false || r.ok === false || r.sucesso === false ||
                ["error","failed","failure","erro"].includes(String(r.status).toLowerCase())) throw Error();
            return r;
        } finally {
            clearTimeout(limite);
        }
    }

    function chavePlano(c) {
        return "eg:checkout:" + c.barbearia.id + ":" + c.usuario.id;
    }

    function linkPagamento(valor) {
        const link = new URL(valor);
        const dominios = ["mercadopago.com.br","www.mercadopago.com.br","sandbox.mercadopago.com.br",
            "mercadopago.com","www.mercadopago.com","sandbox.mercadopago.com"];
        if (link.protocol !== "https:" || link.port || link.username || link.password ||
            !dominios.includes(link.hostname)) throw Error();
        return link.href;
    }

    const ORDEM_PLANOS = {
        essencial: 1,
        essential: 1,
        profissional: 2,
        pro: 3,
        barbearia_pro: 3,
        "barbearia-pro": 3
    };


    function obterElemento(id) {
        return document.getElementById(id);
    }


    function normalizarCodigo(codigo) {
        return String(codigo || "")
            .trim()
            .toLowerCase()
            .replace(/\s+/g, "_");
    }


    function formatarMoeda(valor) {
        return Number(valor || 0).toLocaleString("pt-BR", {
            style: "currency",
            currency: "BRL"
        });
    }


    function formatarLimite(valor, singular, plural) {
        if (valor === null || valor === undefined) {
            return `${plural} ilimitados`;
        }

        const numero = Number(valor);

        return numero === 1
            ? `1 ${singular}`
            : `${numero} ${plural}`;
    }


    const whatsappManual = "WhatsApp manual sem consumo de franquia";

    function recursosDoPlano(plano) {
        const codigo =
            normalizarCodigo(plano?.codigo);

        const base = [
            formatarLimite(
                plano?.limite_profissionais,
                "profissional",
                "profissionais"
            ),

            formatarLimite(
                plano?.limite_servicos,
                "serviço",
                "serviços"
            ),

            formatarLimite(
                plano?.limite_produtos,
                "produto",
                "produtos"
            ),

            whatsappManual
        ];


        if (
            codigo === "essencial" ||
            codigo === "essential"
        ) {
            return base.concat([
                "Agenda e clientes",
                "Financeiro básico",
                "Reagendamento do cliente"
            ]);
        }


        if (codigo === "profissional") {
            return base.concat([
                "Financeiro por período e profissional",
                "Relatórios avançados",
                "Exportação em PDF",
                "Metas e comissões",
                "Recuperação de clientes",
                "Permissões de equipe"
            ]);
        }


        return base.concat([
            "Tudo do Profissional",
            "Ranking e comparação da equipe",
            "Lista de espera e encaixe inteligente",
            "Fidelidade de clientes",
            "Previsão de faturamento",
            "Dashboard executivo",
            "Oportunidades automáticas",
            "PDF + Excel"
        ]);
    }


    function ordemPlano(plano) {
        const codigo =
            normalizarCodigo(plano?.codigo);

        return (
            ORDEM_PLANOS[codigo] ||
            Number(plano?.preco_mensal || 0)
        );
    }


    function obterPlanoAtual() {
        const registrado = planosDisponiveis.find(p=>p.id===assinaturaAtual?.plano_id);
        if(registrado)return registrado;
        const planoRpc =
            assinaturaAtual?.plano ||
            assinaturaAtual?.plan ||
            null;

        if (planoRpc) {
            return planoRpc;
        }

        const planoId =
            assinaturaAtual?.plano_id;

        if (!planoId) {
            return null;
        }

        return (
            planosDisponiveis.find(
                (plano) =>
                    plano?.id === planoId
            ) || null
        );
    }


    async function lerAssinatura(loja) {
        const {data,error} = await supabaseV2.from("assinaturas_barbearias")
            .select("id,plano_id,status,cancelar_ao_final,fim_periodo,em_teste,plano_pendente_id,troca_pendente_tipo,troca_efetiva_em")
            .eq("barbearia_id",loja)
            .order("created_at",{ascending:false}).order("id",{ascending:false}).limit(1).maybeSingle();
        if (error || !data?.plano_id || !data.status) throw Error();
        return data;
    }

    function assinaturaConfere(a, e) {
        return !!a && e?.ok === true && e.papel === "admin" &&
            typeof e.acesso_bloqueado === "boolean" && e.plano?.id === a.plano_id &&
            e.teste?.em_teste === (a.em_teste === true);
    }

    function estadoDosPlanos(a) {
        return JSON.stringify([a.id,a.plano_id,a.status,a.em_teste,a.cancelar_ao_final,
            a.fim_periodo,a.plano_pendente_id,a.troca_pendente_tipo,a.troca_efetiva_em]);
    }

    async function revisarAntesDeAlterar(c) {
        const a = await lerAssinatura(c.barbearia.id);
        if (c !== contextoAdmin()) throw Error();
        const e = window.permissoesSaaS.obterEstado();
        if (!assinaturaConfere(a,e) || !assinaturaAtual ||
            estadoDosPlanos(assinaturaAtual) !== estadoDosPlanos(a)) {
            await atualizarStatus();
            return false;
        }
        return true;
    }

    function obterEstadoTeste() {

        const teste =
            permissoesAtual?.teste &&
            typeof permissoesAtual.teste ===
                "object"
                ? permissoesAtual.teste
                : {};


        const emTeste =
            assinaturaAtual?.em_teste === true ||
            teste.em_teste === true ||
            teste.ativo === true ||
            permissoesAtual?.em_teste ===
                true;


        const expirado =
            teste.expirado === true ||
            teste.teste_expirado === true ||
            permissoesAtual
                ?.acesso_bloqueado === true;


        const testeIniciaEm =
            teste.teste_inicia_em ||
            teste.inicia_em ||
            teste.inicio ||
            permissoesAtual
                ?.teste_inicia_em ||
            null;


        const testeTerminaEm =
            teste.teste_termina_em ||
            teste.termina_em ||
            teste.fim ||
            permissoesAtual
                ?.teste_termina_em ||
            null;


        let diasRestantes = 0;


        if (
            testeTerminaEm &&
            !expirado
        ) {
            const fim =
                new Date(
                    testeTerminaEm
                );


            if (
                !Number.isNaN(
                    fim.getTime()
                )
            ) {
                diasRestantes =
                    Math.max(
                        0,
                        Math.ceil(
                            (
                                fim.getTime() -
                                Date.now()
                            ) /
                            (
                                1000 *
                                60 *
                                60 *
                                24
                            )
                        )
                    );
            }
        }


        return {
            emTeste,
            expirado,
            testeIniciaEm,
            testeTerminaEm,
            diasRestantes
        };
    }


    function obterLimitesTeste() {

        const limites =
            permissoesAtual?.limites ||
            {};


        return {
            profissionais:
                limites.profissionais ??
                limites.limite_profissionais ??
                3,

            servicos:
                limites.servicos ??
                limites.limite_servicos ??
                15,

            produtos:
                limites.produtos ??
                limites.limite_produtos ??
                10,

            whatsapp:
                limites.whatsapp ??
                limites.limite_whatsapp ??
                100
        };
    }


    function formatarDataTeste(
        valor
    ) {

        if (!valor) {
            return "";
        }


        const data =
            new Date(valor);


        if (
            Number.isNaN(
                data.getTime()
            )
        ) {
            return "";
        }


        return data.toLocaleDateString(
            "pt-BR",
            {
                day: "2-digit",
                month: "2-digit",
                year: "numeric"
            }
        );
    }


    async function carregarPlanos() {

        const { data, error } =
            await supabaseV2
                .from("planos")
                .select(`
                    id,
                    codigo,
                    nome,
                    descricao,
                    preco_mensal,
                    limite_profissionais,
                    limite_servicos,
                    limite_produtos,
                    limite_whatsapp_mes,
                    permite_whatsapp,
                    permite_relatorios_avancados,
                    permite_recursos_premium,
                    ativo
                `)
                .eq(
                    "ativo",
                    true
                )
                .order(
                    "preco_mensal",
                    {
                        ascending: true
                    }
                );


        if (error) {
            throw error;
        }


        if (!data?.length) throw Error();
        return data;
    }

    async function contarRecursosAtivos(
        barbeariaId
    ) {

        const [
            profissionaisResposta,
            servicosResposta,
            produtosResposta
        ] = await Promise.all([


            supabaseV2
                .from("profissionais")
                .select(
                    "id",
                    {
                        count: "exact",
                        head: true
                    }
                )
                .eq(
                    "barbearia_id",
                    barbeariaId
                )
                .eq(
                    "ativo",
                    true
                ),


            supabaseV2
                .from("servicos_v2")
                .select(
                    "id",
                    {
                        count: "exact",
                        head: true
                    }
                )
                .eq(
                    "barbearia_id",
                    barbeariaId
                )
                .eq(
                    "ativo",
                    true
                ),


            supabaseV2.rpc("eg_contar_produtos_plano_v1", {p_loja:barbeariaId})
        ]);


        if (
            profissionaisResposta.error
        ) {
            throw profissionaisResposta.error;
        }


        if (
            servicosResposta.error
        ) {
            throw servicosResposta.error;
        }


        return {

            profissionais:
                profissionaisResposta.count,

            servicos:
                servicosResposta.count,

            produtos: produtosResposta.error ? null : produtosResposta.data,

        };
    }


    function planoComportaUso(
        plano,
        uso
    ) {

        if (![uso.profissionais,uso.servicos,uso.produtos,plano?.limite_produtos].every(n=>Number.isInteger(n)&&n>=0)) {
            return {ok:false,motivo:"Não foi possível conferir os limites. Recarregue o painel."};
        }
        const limiteProfissionais =
            plano?.limite_profissionais;

        const limiteServicos =
            plano?.limite_servicos;

        const limiteProdutos =
            plano?.limite_produtos;


        if (
            limiteProfissionais !== null &&
            limiteProfissionais !==
                undefined &&
            uso.profissionais >
                Number(
                    limiteProfissionais
                )
        ) {

            return {
                ok: false,
                motivo:
                    `Este plano aceita até ${limiteProfissionais} ` +
                    (
                        Number(
                            limiteProfissionais
                        ) === 1
                            ? "profissional ativo."
                            : "profissionais ativos."
                    )
            };
        }


        if (
            limiteServicos !== null &&
            limiteServicos !==
                undefined &&
            uso.servicos >
                Number(
                    limiteServicos
                )
        ) {

            return {
                ok: false,
                motivo:
                    `Este plano aceita até ${limiteServicos} serviços ativos.`
            };
        }


        if (
            limiteProdutos !== null &&
            limiteProdutos !==
                undefined &&
            uso.produtos !== null &&
            uso.produtos !==
                undefined &&
            Number(uso.produtos) >
                Number(
                    limiteProdutos
                )
        ) {

            return {
                ok: false,
                motivo:
                    `Este plano aceita até ${limiteProdutos} produtos ativos.`
            };
        }


        return {
            ok: true,
            motivo: ""
        };
    }


    function formatarDataAssinatura(valor) {
        if (/^\d{4}-\d{2}-\d{2}$/.test(valor))return valor.split("-").reverse().join("/");
        if (!valor) {
            return "";
        }

        const data = new Date(valor);

        if (Number.isNaN(data.getTime())) {
            return "";
        }

        return data.toLocaleDateString("pt-BR", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric"
        });
    }


    function cancelamentoAgendadoVigente() {
        if (assinaturaAtual?.cancelar_ao_final !== true) {
            return false;
        }

        const fim = new Date(
            assinaturaAtual?.fim_periodo || ""
        ).getTime();

        return (
            Number.isFinite(fim) &&
            fim > Date.now()
        );
    }


    function assinaturaPagaAtualVigente() {
        if (permissoesAtual?.acesso_bloqueado !== false || obterEstadoTeste().emTeste) return false;
        const status = String(
            assinaturaAtual?.status || ""
        ).trim().toLowerCase();

        if (cancelamentoAgendadoVigente()) {
            return true;
        }

        return (
            status === "ativa" &&
            assinaturaAtual?.em_teste !== true &&
            assinaturaAtual?.cancelar_ao_final !== true
        );
    }


    function trocaAgendada() {
        return ["upgrade","downgrade"].includes(assinaturaAtual?.troca_pendente_tipo) &&
            !!assinaturaAtual?.plano_pendente_id && !!assinaturaAtual?.troca_efetiva_em &&
            Number.isFinite(Date.parse(assinaturaAtual.troca_efetiva_em));
    }

    function textoTroca() {
        const destino = planosDisponiveis.find(p=>p.id===assinaturaAtual.plano_pendente_id);
        const nome = destino?.nome || "o novo plano";
        const valor = destino ? " ("+formatarMoeda(destino.preco_mensal)+" por mês)" : "";
        const quando = assinaturaAtual.troca_efetiva_em;
        const agenda = Date.parse(quando) > Date.now()
            ? "Troca para "+nome+valor+" agendada para "+formatarDataAssinatura(quando)+"."
            : "Aguardando confirmação do pagamento para ativar "+nome+valor+".";
        return agenda+" Seu plano atual continua até a aprovação da cobrança no novo valor.";
    }

    async function agendarTroca(c, plano) {
        if (!assinaturaPagaAtualVigente() || cancelamentoAgendadoVigente() || assinaturaAtual.plano_pendente_id) {
            return avisar("Confira a assinatura atual antes de solicitar outra troca.", atualizarStatus, "Atualizar assinatura");
        }
        const atual = obterPlanoAtual();
        const tipo = ordemPlano(plano) > ordemPlano(atual) ? "upgrade" : "downgrade";
        const valor = formatarMoeda(plano.preco_mensal);
        if (!window.confirm(`Trocar de ${atual.nome} para ${plano.nome} por ${valor} ao mês?\n\nA próxima cobrança será na mesma assinatura, sem pagamento agora. O novo plano será liberado após a aprovação da mensalidade de ${valor}.`)) return;
        avisar("Conferindo a assinatura…");
        if (tipo === "downgrade") {
            const uso = await contarRecursosAtivos(c.barbearia.id);
            if (c !== contextoAdmin()) return;
            const conferencia = planoComportaUso(plano, uso);
            if (!conferencia.ok) return avisar(conferencia.motivo);
        }
        if (!await revisarAntesDeAlterar(c)) return;
        // A função já instalada atende aos dois sentidos da troca.
        await chamar(c, "solicitar-downgrade-mercado-pago", plano, {
            tipo_troca: tipo,
            plano_atual_codigo: atual.codigo,
            valor_centavos: Math.round(Number(plano.preco_mensal)*100)
        });
        if (!await recarregar(c)) return;
        if (trocaAgendada() && assinaturaAtual.troca_pendente_tipo === tipo && assinaturaAtual.plano_pendente_id === plano.id) {
            avisar("Pedido de troca registrado na sua assinatura.", atualizarStatus, "Atualizar assinatura");
            obterElemento("planos-status-atual")?.scrollIntoView({block:"center"});
        } else {
            avisar("A troca ainda não foi confirmada. Consulte a assinatura antes de repetir.", atualizarStatus, "Atualizar assinatura");
        }
    }

    async function cancelarAssinaturaAtual(c) {
        if (emRetorno() || !assinaturaPagaAtualVigente() || cancelamentoAgendadoVigente()) return;
        if (!window.confirm(`Cancelar a renovação de ${obterPlanoAtual()?.nome || "seu plano"} ao final do período pago?`)) return;
        avisar("Conferindo o cancelamento…");
        if (!await revisarAntesDeAlterar(c)) return;
        await chamar(c, "cancelar-assinatura-mercado-pago");
        if (!await recarregar(c)) return;
        if (cancelamentoAgendadoVigente()) {
            avisar("Cancelamento agendado. Seu acesso continua até "+formatarDataAssinatura(assinaturaAtual.fim_periodo)+".");
        } else if (assinaturaAtual.status === "cancelada" && permissoesAtual.acesso_bloqueado) {
            avisar("Assinatura cancelada.");
        } else {
            avisar("O cancelamento ainda não foi confirmado. Confira a assinatura antes de repetir.", atualizarStatus, "Atualizar assinatura");
        }
    }

    async function abrirPagamento(c, plano) {
        avisar("Conferindo a assinatura…");
        if (!await revisarAntesDeAlterar(c)) return;
        if (assinaturaPagaAtualVigente()) return;
        const r = await chamar(c, "criar-assinatura-mercado-pago", plano);
        const link = linkPagamento(r.checkout_url);
        if (c !== contextoAdmin()) return;
        // Apenas o código do plano. A confirmação e o acesso dependem do servidor.
        try { sessionStorage.setItem(chavePlano(c), plano.codigo); } catch {}
        avisar("Redirecionando para o Mercado Pago…");
        redirecionando = true;
        try { window.location.assign(link); } catch (erro) { redirecionando = false; throw erro; }
    }

    function criarBotaoPlano(
        plano,
        planoAtual,
        uso
    ) {

        const codigoAtual =
            normalizarCodigo(
                planoAtual?.codigo
            );

        const codigoPlano =
            normalizarCodigo(
                plano?.codigo
            );


        const estadoTeste =
            obterEstadoTeste();


        /*
         * Durante o teste grátis
         * NENHUM plano pago é considerado
         * plano atual.
         */
        const atual =
            !estadoTeste.emTeste &&
            assinaturaPagaAtualVigente() &&
            codigoAtual &&
            codigoPlano === codigoAtual;


        const ordemAtual =
            ordemPlano(planoAtual);

        const ordemDestino =
            ordemPlano(plano);


        const resultadoLimite =
            planoComportaUso(
                plano,
                uso
            );


        const botao =
            document.createElement(
                "button"
            );


        botao.type =
            "button";


        botao.className =
            atual
                ? "botao-secundario-admin"
                : "botao-principal-admin";


        botao.style.width =
            "100%";

        botao.style.marginTop =
            "18px";


        if (permissoesAtual?.ok!==true || permissoesAtual.papel!=="admin" ||
            typeof permissoesAtual.acesso_bloqueado!=="boolean" || !assinaturaAtual?.status ||
            (assinaturaAtual.em_teste===false && permissoesAtual.teste?.em_teste===true) ||
            (assinaturaAtual.status==="ativa" && !obterEstadoTeste().emTeste && !assinaturaAtual.cancelar_ao_final && permissoesAtual.acesso_bloqueado)) {
            botao.disabled=true;
            botao.textContent="Confira a assinatura antes de pagar. Recarregue o painel.";
            return botao;
        }
        if (pendenciaAnterior()) {
            botao.disabled = true;
            botao.textContent = "Conferir assinatura no Mercado Pago";
            return botao;
        }
        if (atual) {
            botao.textContent =
                "Plano atual";

            botao.disabled =
                true;

            return botao;
        }


        if (
            assinaturaPagaAtualVigente() && trocaAgendada() &&
            assinaturaAtual?.plano_pendente_id === plano?.id
        ) {
            botao.textContent =
                Date.parse(assinaturaAtual.troca_efetiva_em)>Date.now() ? "Troca agendada" : "Aguardando pagamento";

            botao.disabled =
                true;

            return botao;
        }


        if (assinaturaAtual.status === "inadimplente" && !assinaturaAtual.em_teste) {
            botao.textContent = "Regularize a assinatura no Mercado Pago";
            botao.disabled = true;
            return botao;
        }
        if (assinaturaPagaAtualVigente() && (cancelamentoAgendadoVigente() || assinaturaAtual.plano_pendente_id)) {
            botao.disabled = true;
            botao.textContent = cancelamentoAgendadoVigente() ? "Cancelamento agendado" :
                "Outra troca pendente";
            return botao;
        }
        /*
         * Durante o trial o cliente
         * pode contratar QUALQUER plano.
         */
        if (
            !assinaturaPagaAtualVigente()
        ) {

            botao.textContent =
                `Assinar ${plano.nome}`;

        } else {

            if (
                ordemDestino <
                    ordemAtual &&
                !resultadoLimite.ok
            ) {

                botao.textContent =
                    resultadoLimite.motivo;

                botao.disabled =
                    true;

                botao.title =
                    resultadoLimite.motivo;

                return botao;
            }


            botao.textContent =
                ordemDestino >
                ordemAtual
                    ? "Agendar upgrade"
                    : "Agendar plano menor";
        }


        const dono = contextoAdmin();
        botao.addEventListener("click", () => executarUmaVez(async c => {
            if (c !== dono || !botao.isConnected || emRetorno()) return;
            if (assinaturaPagaAtualVigente()) {
                await agendarTroca(c, plano);
            } else {
                await abrirPagamento(c, plano);
            }
        }));
        return botao;
    }

    function renderizarPlanoAtual(
        planoAtual,
        uso
    ) {

        const titulo =
            obterElemento(
                "planos-plano-atual"
            );

        const resumo =
            obterElemento(
                "planos-resumo-atual"
            );


        if (
            !titulo ||
            !resumo
        ) {
            return;
        }


        document.getElementById("botao-cancelar-assinatura")?.remove();
        const estadoTeste = obterEstadoTeste();

        /*
         * TESTE GRÁTIS
         * É tratado como acesso próprio,
         * independente do plano-base.
         */
        if (
            estadoTeste.emTeste &&
            !estadoTeste.expirado
        ) {

            const limites =
                obterLimitesTeste();


            titulo.textContent =
                "Teste Grátis — 7 dias";


            const terminaEm =
                formatarDataTeste(
                    estadoTeste
                        .testeTerminaEm
                );


            const dias =
                estadoTeste
                    .diasRestantes;


            const partes = [
                `${dias} dia${dias === 1 ? "" : "s"} restante${dias === 1 ? "" : "s"}`,
                `${limites.profissionais} profissionais`,
                `${limites.servicos} serviços`,
                `${limites.produtos} produtos`,
                whatsappManual
            ];


            if (terminaEm) {
                partes.splice(
                    1,
                    0,
                    `termina em ${terminaEm}`
                );
            }


            resumo.textContent =
                partes.join(" • ") + ".";


            return;
        }


        /*
         * TESTE EXPIRADO
         */
        if (
            estadoTeste.emTeste &&
            estadoTeste.expirado
        ) {

            titulo.textContent =
                "Teste grátis encerrado";


            resumo.textContent =
                "Seu período gratuito de 7 dias terminou. Escolha um dos planos abaixo para continuar usando o EasyGend.";


            return;
        }


        /*
         * ASSINATURA NORMAL
         */
        if (!planoAtual) {

            titulo.textContent =
                "Plano não identificado";

            resumo.textContent =
                "Não foi possível identificar os dados do plano atual.";

            return;
        }


        if (!assinaturaPagaAtualVigente() && assinaturaAtual?.status!=="ativa") {
            titulo.textContent="Assinatura sem acesso ativo";
            resumo.textContent="Confira o status da sua assinatura antes de iniciar outro pagamento.";
            return;
        }
        titulo.textContent =
            planoAtual.nome;


        const status =
            String(
                assinaturaAtual?.status || ""
            ).trim() ||
            "status não informado";


        const textoWhatsapp = whatsappManual;
        const cancelamentoVigente =
            cancelamentoAgendadoVigente();


        const dataFim =
            formatarDataAssinatura(
                assinaturaAtual?.fim_periodo
            );

        if (cancelamentoVigente) {
            resumo.textContent =
                `${formatarMoeda(
                    planoAtual.preco_mensal
                )}/mês • Cancelamento agendado` +
                (dataFim
                    ? ` • acesso até ${dataFim}`
                    : "") +
                ` • ${textoWhatsapp}.`;
        } else if (trocaAgendada()) {
            resumo.textContent = textoTroca();
        } else {
            resumo.textContent =
                `${formatarMoeda(
                    planoAtual.preco_mensal
                )}/mês • ` +
                `Assinatura ${status} • ` +
                `${textoWhatsapp}.`;
        }

        if (pendenciaAnterior()) {
            resumo.textContent = "Há uma troca de plano pendente. Confira as assinaturas no Mercado Pago antes de fazer outra alteração. Entre em contato com o suporte para verificar o vínculo anterior.";
        }
        const cardStatus = obterElemento(
            "planos-status-atual"
        );

        if (!cardStatus) {
            return;
        }

        cardStatus
            .querySelector("#botao-cancelar-assinatura")
            ?.remove();

        const statusNormalizado = String(
            assinaturaAtual?.status || ""
        ).trim().toLowerCase();

        const podeCancelar =
            !pendenciaAnterior() && assinaturaPagaAtualVigente() &&
            statusNormalizado === "ativa" &&
            !cancelamentoVigente;

        if (podeCancelar) {
            const botaoCancelar =
                document.createElement("button");

            botaoCancelar.id =
                "botao-cancelar-assinatura";
            botaoCancelar.type = "button";
            botaoCancelar.className =
                "botao-secundario-admin";
            botaoCancelar.textContent =
                "Cancelar assinatura";
            botaoCancelar.style.marginTop = "16px";

            botaoCancelar.addEventListener(
                "click",
                async function () {
                    botaoCancelar.disabled = true;

                    try {
                        await executarUmaVez(cancelarAssinaturaAtual);
                    } finally {
                        if (
                            document.body.contains(
                                botaoCancelar
                            )
                        ) {
                            botaoCancelar.disabled = false;
                        }
                    }
                }
            );

            cardStatus.appendChild(
                botaoCancelar
            );
        }
    }


    function renderizarPlanos(
        uso
    ) {

        const container =
            obterElemento(
                "lista-planos-admin"
            );


        if (!container) {
            return;
        }


        container.innerHTML =
            "";


        const planoAtual =
            obterPlanoAtual();


        const estadoTeste =
            obterEstadoTeste();


        const emTeste =
            estadoTeste.emTeste ===
            true;


        planosDisponiveis.forEach(
            function (plano) {

                const artigo =
                    document.createElement(
                        "article"
                    );


                artigo.className =
                    "card-admin";


                /*
                 * Durante o teste grátis
                 * nenhum plano pago recebe
                 * a etiqueta PLANO ATUAL.
                 */
                const atual =
                    !emTeste && assinaturaPagaAtualVigente() &&
                    normalizarCodigo(
                        plano?.codigo
                    ) ===
                    normalizarCodigo(
                        planoAtual?.codigo
                    );


                if (atual) {

                    artigo.style.outline =
                        "2px solid var(--cor-destaque, currentColor)";
                }


                const etiqueta =
                    document.createElement(
                        "span"
                    );


                etiqueta.className =
                    "card-admin-etiqueta";


                etiqueta.textContent =
                    atual
                        ? "PLANO ATUAL"
                        : "PLANO";


                const titulo =
                    document.createElement(
                        "h2"
                    );


                titulo.textContent =
                    plano.nome;


                titulo.style.marginTop =
                    "8px";


                const preco =
                    document.createElement(
                        "strong"
                    );


                preco.textContent =
                    `${formatarMoeda(
                        plano.preco_mensal
                    )}/mês`;


                preco.style.display =
                    "block";


                preco.style.fontSize =
                    "1.45rem";


                preco.style.marginTop =
                    "10px";


                const descricao =
                    document.createElement(
                        "p"
                    );


                descricao.className =
                    "texto-secundario-admin";


                descricao.textContent =
                    (/whatsapp|lembretes/i.test(plano.descricao||"") ? "" : plano.descricao) ||
                    "Plano de gestão para sua barbearia.";


                descricao.style.marginTop =
                    "10px";


                const lista =
                    document.createElement(
                        "ul"
                    );


                lista.style.margin =
                    "18px 0 0";


                lista.style.paddingLeft =
                    "20px";


                recursosDoPlano(
                    plano
                ).forEach(
                    function (recurso) {

                        const item =
                            document.createElement(
                                "li"
                            );


                        item.textContent =
                            recurso;


                        item.style.marginBottom =
                            "8px";


                        lista.appendChild(
                            item
                        );
                    }
                );


                const botao =
                    criarBotaoPlano(
                        plano,
                        planoAtual,
                        uso
                    );


                artigo.appendChild(
                    etiqueta
                );

                artigo.appendChild(
                    titulo
                );

                artigo.appendChild(
                    preco
                );

                artigo.appendChild(
                    descricao
                );

                artigo.appendChild(
                    lista
                );

                artigo.appendChild(
                    botao
                );


                container.appendChild(
                    artigo
                );
            }
        );
    }


    async function carregarTelaPlanos() {
        const c = contextoAdmin();
        if (!c || !obterElemento("pagina-planos")) return false;
        if (leitura) return leitura;
        const loja = c.barbearia.id;
        const tarefa = (async () => {
            try {
                const [a, planos, e, uso] = await Promise.all([
                    lerAssinatura(loja), carregarPlanos(), window.permissoesSaaS.carregar(true),
                    contarRecursosAtivos(loja).catch(()=>({profissionais:null,servicos:null,produtos:null}))
                ]);
                if (c !== contextoAdmin()) return false;
                if (!assinaturaConfere(a,e)) throw Error();
                assinaturaAtual = {...a, assinatura_id:a.id, plano:e.plano};
                planosDisponiveis = planos;
                permissoesAtual = e;
                renderizarPlanoAtual(obterPlanoAtual(),uso);
                renderizarPlanos(uso);
                return true;
            } catch {
                if (c !== contextoAdmin()) return false;
                assinaturaAtual = null;
                obterElemento("lista-planos-admin")?.replaceChildren();
                obterElemento("botao-cancelar-assinatura")?.remove();
                obterElemento("planos-plano-atual").textContent = "Assinatura não verificada";
                obterElemento("planos-resumo-atual").textContent = "Não foi possível conferir o plano atual.";
                if (emRetorno()) avisar("Consulte a confirmação antes de pagar novamente.", confirmarRetornoMercadoPago);
                else avisar("Confira a conexão e tente novamente.", atualizarStatus, "Atualizar assinatura");
                return false;
            }
        })();
        leitura = tarefa;
        atualizarBotoes();
        try { return await tarefa; }
        finally {
            if (leitura === tarefa) leitura = null;
            atualizarBotoes();
        }
    }

    async function recarregar(c) {
        if (leitura) await leitura;
        if (c !== contextoAdmin()) return false;
        const ok = await carregarTelaPlanos();
        return ok && c === contextoAdmin();
    }

    async function atualizarStatus() {
        const c = contextoAdmin();
        if (!c || !await recarregar(c)) return;
        if (emRetorno()) return confirmarRetornoMercadoPago();
        if (c && assinaturaAtual && c === contextoAdmin()) avisar("Assinatura atualizada. Confira o plano e as datas abaixo.");
    }

    function confirmarRetornoMercadoPago() {
        if (!emRetorno()) return;
        return executarUmaVez(async c => {
            if (leitura) await leitura;
            if (c !== contextoAdmin()) return;
            if (!assinaturaAtual && !await recarregar(c)) return;
            if (trocaAgendada()) {
                const url = new URL(location.href);
                url.searchParams.delete("pagamento");
                history.replaceState(history.state, "", url.href);
                avisar("Sua troca já está registrada. Não é necessário abrir outro pagamento.", atualizarStatus, "Atualizar assinatura");
                return;
            }
            if (pendenciaAnterior()) {
                avisar("Confira a troca pendente no Mercado Pago antes de pagar novamente.", atualizarStatus, "Atualizar assinatura");
                return;
            }
            avisar("Conferindo o pagamento com o Mercado Pago…");
            if (!processado) {
                const r = await chamar(c, "confirmar-assinatura-mercado-pago");
                if (c !== contextoAdmin()) return;
                // A confirmação da assinatura devolve "confirmado". O webhook usa outro formato.
                if (r.confirmado === false && ["cancelled","canceled"].includes(r.status_mercado_pago)) {
                    if (!await recarregar(c)) return;
                    const url = new URL(location.href);
                    url.searchParams.delete("pagamento");
                    history.replaceState(history.state, "", url.href);
                    try { sessionStorage.removeItem(chavePlano(c)); } catch {}
                    avisar("O Mercado Pago informou que essa contratação foi cancelada. Confira seu plano atual.");
                    return;
                }
                processado = r.ok === true && r.confirmado === true && r.status === "ativa";
                planoConfirmado = processado ? r.plano?.codigo : null;
            }
            if (!await recarregar(c)) return;
            let esperado = null;
            try { esperado = sessionStorage.getItem(chavePlano(c)); } catch {}
            const ativo = assinaturaPagaAtualVigente() && assinaturaAtual.status === "ativa" &&
                !assinaturaAtual.cancelar_ao_final && !assinaturaAtual.plano_pendente_id &&
                !!planoConfirmado && planoConfirmado === permissoesAtual.plano.codigo && (!esperado || esperado === permissoesAtual.plano.codigo);
            if (!processado || !ativo) {
                avisar(processado ? "Assinatura autorizada. Aguardando a atualização do plano. Não pague novamente." :
                    "Pagamento em análise. Verifique a confirmação antes de pagar novamente.", confirmarRetornoMercadoPago);
                return;
            }
            const url = new URL(location.href);
            url.searchParams.delete("pagamento");
            history.replaceState(history.state, "", url.href);
            try { sessionStorage.removeItem(chavePlano(c)); } catch {}
            processado = false;
            avisar("Assinatura confirmada. O plano " + obterPlanoAtual().nome + " está ativo.");
        });
    }

    function limparCachePlanos() {
        const titulo = obterElemento("planos-plano-atual");
        const resumo = obterElemento("planos-resumo-atual");
        if (titulo) titulo.textContent = "Carregando plano…";
        if (resumo) resumo.textContent = "";
        assinaturaAtual = permissoesAtual = operacao = leitura = null;
        planosDisponiveis = [];
        processado = redirecionando = false;
        planoConfirmado = null;
        obterElemento("lista-planos-admin")?.replaceChildren();
        obterElemento("botao-cancelar-assinatura")?.remove();
        avisar("");
    }

    document.addEventListener("admin:autenticado", () => {
        if (emRetorno() && contextoAdmin()) {
            window.adminApp.abrirPagina("planos");
            confirmarRetornoMercadoPago();
        }
    });
    document.addEventListener("admin:pagina-aberta", e => {
        if (e.detail?.pagina === "planos") carregarTelaPlanos();
    });
    document.addEventListener("saas:contexto-limpo", limparCachePlanos);
    window.addEventListener("pageshow", e => {
        if (e.persisted && contextoAdmin()) {
            redirecionando = false;
            if (emRetorno()) confirmarRetornoMercadoPago();
            else if (obterElemento("pagina-planos")?.classList.contains("ativa")) atualizarStatus();
        }
    });
    window.addEventListener("permissoes:atualizadas", e => {
        if (e.detail && contextoAdmin()) permissoesAtual = e.detail;
    });


    document.addEventListener("visibilitychange", () => {
        if (!document.hidden && trocaAgendada() && !operacao && !emRetorno() &&
            obterElemento("pagina-planos")?.classList.contains("ativa")) atualizarStatus();
    });

    window.adminPlanos = {

        carregar:
            carregarTelaPlanos,

        obterAssinatura:
            function () {

                return assinaturaAtual;
            },

        obterPlanoAtual:
            obterPlanoAtual
    };

})();