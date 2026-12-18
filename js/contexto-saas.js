(function () {
    "use strict";

    let contextoAtual = null;
    let carregando = null;

    // Invalida leituras pendentes antes de aceitar uma nova sessão.
    let geracao = 0;
    let usuarioDaPagina = null;
    let reiniciando = false;

    function reiniciarPagina() {
        if (reiniciando) return;
        reiniciando = true;
        document.documentElement.style.visibility = "hidden";
        document.documentElement.inert = true;
        try {
            limpar();
        } finally {
            // Não transferir retorno de pagamento nem fragmento da conta anterior.
            const destino = new URL(window.location.href);
            destino.search = "";
            destino.hash = "";
            window.location.replace(destino.href);
        }
    }

    function conferir(versao, usuario) {
        if (reiniciando || geracao !== versao) {
            throw new Error("A sessão mudou. Carregamento descartado.");
        }
        if (usuarioDaPagina && usuarioDaPagina !== usuario) {
            reiniciarPagina();
            throw new Error("A conta mudou.");
        }
        usuarioDaPagina = usuario;
    }

    function erroControlado(mensagem, erroTecnico) {
        if (erroTecnico) {
            console.error(mensagem, erroTecnico);
        }

        return new Error(mensagem);
    }

    async function carregar() {
        if (reiniciando) throw new Error("Aguarde a troca de conta.");
        if (contextoAtual) return contextoAtual;
        if (carregando) return carregando;

        const versao = geracao;
        const pedido = (async function () {
            const {
                data: { session },
                error: erroSessao
            } = await supabaseV2.auth.getSession();

            if (erroSessao) {
                throw erroControlado(
                    "Não foi possível validar sua sessão. Tente novamente.",
                    erroSessao
                );
            }

            if (!session?.user?.id) {
                throw new Error("Usuário não autenticado.");
            }

            conferir(versao, session.user.id);
            const { data: vinculo, error: erroVinculo } =
                await supabaseV2
                    .from("usuarios_barbearias")
                    .select("id, user_id, barbearia_id, papel, ativo")
                    .eq("user_id", session.user.id)
                    .eq("ativo", true)
                    .limit(2)
                    .maybeSingle();

            conferir(versao, session.user.id);
            // maybeSingle recusa mais de um vínculo. Não escolher uma empresa por acaso.
            if (erroVinculo) {
                throw erroControlado(
                    "Não foi possível carregar o vínculo da sua conta com a barbearia.",
                    erroVinculo
                );
            }

            if (!vinculo?.barbearia_id || vinculo.user_id !== session.user.id || vinculo.ativo !== true || !["admin", "profissional"].includes(vinculo.papel)) {
                throw new Error(
                    "Este usuário não possui uma barbearia ativa vinculada."
                );
            }

            const { data: barbearia, error: erroBarbearia } =
                await supabaseV2
                    .from("barbearias")
                    .select("id, nome, slug, timezone, ativo")
                    .eq("id", vinculo.barbearia_id)
                    .eq("ativo", true)
                    .single();

            conferir(versao, session.user.id);
            if (erroBarbearia || barbearia?.id !== vinculo.barbearia_id || barbearia.ativo !== true) {
                throw erroControlado(
                    "Não foi possível carregar os dados da barbearia.",
                    erroBarbearia
                );
            }

            contextoAtual = {
                usuario: session.user,
                vinculo,
                barbearia,
                barbeariaId: barbearia.id,
                papel: vinculo.papel
            };

            document.dispatchEvent(
                new CustomEvent("saas:contexto-carregado", {
                    detail: contextoAtual
                })
            );

            return contextoAtual;
        })();

        carregando = pedido;
        try {
            return await pedido;
        } finally {
            if (carregando === pedido) carregando = null;
        }
    }

    function obter() {
        return contextoAtual;
    }

    function obterBarbeariaId() {
        return contextoAtual?.barbeariaId || null;
    }

    function obterPapel() {
        return contextoAtual?.papel || null;
    }

    function limpar() {
        geracao++;
        contextoAtual = null;
        carregando = null;

        document.dispatchEvent(
            new CustomEvent("saas:contexto-limpo")
        );
    }

    window.contextoSaaS = {
        carregar,
        obter,
        obterBarbeariaId,
        obterPapel,
        limpar
    };

    // Callback síncrono para não aguardar o próprio bloqueio interno do Supabase.
    supabaseV2.auth.onAuthStateChange((evento, sessao) => {
        if (reiniciando) return;
        const id = sessao?.user?.id;
        if (usuarioDaPagina && (evento === "SIGNED_OUT" || !id || id !== usuarioDaPagina)) {
            reiniciarPagina();
            return;
        }
        if (evento === "SIGNED_OUT") limpar();
        else if (id) usuarioDaPagina = id;
    });

    window.addEventListener("pageshow", evento => {
        if (evento.persisted && usuarioDaPagina) reiniciarPagina();
    });
})();