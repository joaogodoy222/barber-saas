/* =========================================================
   FUSO HORÁRIO — UTILITÁRIO COMPARTILHADO
   =========================================================
   Extraído de agendamento.js para ser reaproveitado em todo
   o painel (agenda.js, agendamento-manual.js, financeiro.js,
   detalhes-agendamento.js, clientes.js, visao-geral.js).

   Por que isso existe:
   `new Date(ano, mes, dia, hora, minuto)` e
   `toLocaleDateString()/toLocaleTimeString()` sem `timeZone`
   sempre usam o fuso horário do SISTEMA OPERACIONAL de quem
   está com o navegador aberto — não o fuso cadastrado da
   barbearia. Se o admin/profissional estiver com o aparelho
   em outro fuso (viagem, notebook mal configurado, etc.), os
   agendamentos criados manualmente saem com o horário ERRADO
   no banco, e os já existentes podem ser exibidos no dia/hora
   errados na tela.

   Este arquivo deve ser incluído (<script>) ANTES de
   agenda.js, agendamento-manual.js, financeiro.js,
   detalhes-agendamento.js, clientes.js e visao-geral.js.
   ========================================================= */

(function () {
    "use strict";

    const TIMEZONE_PADRAO = "America/Sao_Paulo";


    // ---------------------------------------------------
    // Descobre o fuso horário cadastrado da barbearia
    // ---------------------------------------------------
    function obterTimezoneBarbearia() {

        const contexto =
            window.contextoSaaS?.obter?.() || null;

        return (
            contexto?.barbearia?.timezone ||
            contexto?.timezone ||
            TIMEZONE_PADRAO
        );
    }


    // ---------------------------------------------------
    // Converte um horário "de parede" (ano/mês/dia/hora/min)
    // no fuso da barbearia para o instante UTC correto.
    // (mesmo algoritmo já usado em agendamento.js)
    // ---------------------------------------------------
    function converterParaUtcNoFusoDaBarbearia(
        ano,
        mes,
        dia,
        hora,
        minuto,
        timeZone
    ) {

        const fuso =
            timeZone || obterTimezoneBarbearia();

        if (!fuso) {
            // Último recurso: comportamento antigo (fuso do navegador).
            return new Date(ano, mes - 1, dia, hora, minuto, 0, 0);
        }

        const palpiteUtc =
            Date.UTC(ano, mes - 1, dia, hora, minuto, 0);

        const partes =
            new Intl.DateTimeFormat("en-US", {
                timeZone: fuso,
                hourCycle: "h23",
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit"
            })
                .formatToParts(new Date(palpiteUtc))
                .reduce(function (acumulado, parte) {
                    acumulado[parte.type] = parte.value;
                    return acumulado;
                }, {});

        const comoSeFosseUtc =
            Date.UTC(
                Number(partes.year),
                Number(partes.month) - 1,
                Number(partes.day),
                Number(partes.hour),
                Number(partes.minute),
                Number(partes.second)
            );

        const offsetMs = comoSeFosseUtc - palpiteUtc;

        return new Date(palpiteUtc - offsetMs);
    }


    // ---------------------------------------------------
    // Recebe um <input type="date"> (YYYY-MM-DD) e um
    // <input type="time"> (HH:mm) e devolve um Date UTC
    // correto para o fuso da barbearia. Substitui o padrão
    // perigoso `new Date(`${data}T${hora}:00`)`.
    // ---------------------------------------------------
    function converterInputsParaUtc(valorData, valorHora, timeZone) {

        const [ano, mes, dia] =
            String(valorData || "").split("-").map(Number);

        const [hora, minuto] =
            String(valorHora || "").split(":").map(Number);

        if (!ano || !mes || !dia || Number.isNaN(hora) || Number.isNaN(minuto)) {
            return null;
        }

        return converterParaUtcNoFusoDaBarbearia(
            ano, mes, dia, hora, minuto, timeZone
        );
    }


    // ---------------------------------------------------
    // Formatação de exibição — SEMPRE no fuso da barbearia,
    // nunca no fuso do navegador de quem está olhando.
    // ---------------------------------------------------
    function formatarDataFuso(valor, timeZone) {

        if (!valor) return "—";

        return new Intl.DateTimeFormat("pt-BR", {
            timeZone: timeZone || obterTimezoneBarbearia(),
            day: "2-digit",
            month: "2-digit",
            year: "numeric"
        }).format(new Date(valor));
    }


    function formatarHoraFuso(valor, timeZone) {

        if (!valor) return "--:--";

        return new Intl.DateTimeFormat("pt-BR", {
            timeZone: timeZone || obterTimezoneBarbearia(),
            hour: "2-digit",
            minute: "2-digit"
        }).format(new Date(valor));
    }


    function formatarDataHoraFuso(valor, timeZone) {

        if (!valor) return "—";

        return new Intl.DateTimeFormat("pt-BR", {
            timeZone: timeZone || obterTimezoneBarbearia(),
            dateStyle: "short",
            timeStyle: "short"
        }).format(new Date(valor));
    }


    // ---------------------------------------------------
    // Limites de um dia (00:00:00 até 23:59:59.999) em UTC,
    // calculados no fuso da barbearia — usado para filtros
    // de período (financeiro, agenda, relatórios).
    // ---------------------------------------------------
    function limitesDoDiaEmUtc(anoMesDia, timeZone) {

        const [ano, mes, dia] =
            String(anoMesDia || "").split("-").map(Number);

        const inicio =
            converterParaUtcNoFusoDaBarbearia(ano, mes, dia, 0, 0, timeZone);

        // O próximo início de dia precisa ser calculado como uma nova
        // meia-noite LOCAL no fuso da barbearia. Somar 24 horas ao
        // instante UTC falha em dias de transição de horário de verão,
        // que podem ter 23 ou 25 horas em alguns fusos IANA.
        const proximoDiaUtc = new Date(Date.UTC(ano, mes - 1, dia + 1));

        const fimExclusivo =
            converterParaUtcNoFusoDaBarbearia(
                proximoDiaUtc.getUTCFullYear(),
                proximoDiaUtc.getUTCMonth() + 1,
                proximoDiaUtc.getUTCDate(),
                0,
                0,
                timeZone
            );

        return { inicio, fimExclusivo };
    }


    // ---------------------------------------------------
    // Devolve { data: "YYYY-MM-DD", hora: "HH:mm" } prontos
    // para preencher <input type="date"> / <input type="time">,
    // calculados no fuso da barbearia (não no fuso do
    // navegador). Use isto em vez de getFullYear()/getHours().
    // ---------------------------------------------------
    function formatarInputsDataHora(valor, timeZone) {

        if (!valor) {
            return { data: "", hora: "" };
        }

        const fuso = timeZone || obterTimezoneBarbearia();

        const partes =
            new Intl.DateTimeFormat("en-US", {
                timeZone: fuso,
                hourCycle: "h23",
                year: "numeric",
                month: "2-digit",
                day: "2-digit",
                hour: "2-digit",
                minute: "2-digit"
            })
                .formatToParts(new Date(valor))
                .reduce(function (acumulado, parte) {
                    acumulado[parte.type] = parte.value;
                    return acumulado;
                }, {});

        return {
            data: `${partes.year}-${partes.month}-${partes.day}`,
            hora: `${partes.hour}:${partes.minute}`
        };
    }


    window.fusoHorarioSaaS = {
        TIMEZONE_PADRAO,
        obterTimezoneBarbearia,
        converterParaUtcNoFusoDaBarbearia,
        converterInputsParaUtc,
        formatarDataFuso,
        formatarHoraFuso,
        formatarDataHoraFuso,
        formatarInputsDataHora,
        limitesDoDiaEmUtc
    };

})();