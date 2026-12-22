document.addEventListener("DOMContentLoaded", function () {

    const pagina = document.getElementById("pagina-produtos");

    if (!pagina) {
        return;
    }


    const abas =
        Array.from(
            pagina.querySelectorAll("[data-produtos-aba]")
        );

    const paineis =
        Array.from(
            pagina.querySelectorAll("[data-produtos-painel]")
        );


    function abrirAba(nomeAba) {

        abas.forEach(function (aba) {

            const ativa =
                aba.dataset.produtosAba === nomeAba;

            aba.classList.toggle(
                "ativa",
                ativa
            );

            aba.setAttribute(
                "aria-selected",
                ativa ? "true" : "false"
            );
        });


        paineis.forEach(function (painel) {

            painel.hidden =
                painel.dataset.produtosPainel !== nomeAba;
        });
    }


    abas.forEach(function (aba) {

        aba.addEventListener(
            "click",
            function () {

                abrirAba(
                    aba.dataset.produtosAba
                );
            }
        );
    });


    function obterBarbeariaId() {

        return (
            window.contextoSaaS
                ?.obterBarbeariaId?.() ||
            window.contextoSaaS
                ?.obter?.()
                ?.barbearia
                ?.id ||
            window.contextoSaaS
                ?.obter?.()
                ?.id ||
            null
        );
    }


    function aplicarEstiloLocal() {

        if (
            document.getElementById(
                "easygend-produtos-estilo-v17"
            )
        ) {
            return;
        }


        const estilo =
            document.createElement("style");

        estilo.id =
            "easygend-produtos-estilo-v17";

        estilo.textContent = `
            #pagina-produtos .easygend-produtos-abas{
                display:flex;
                gap:8px;
                margin:0 0 20px;
                padding:5px;
                width:max-content;
                max-width:100%;
                border:1px solid rgba(148,163,184,.16);
                border-radius:14px;
                background:rgba(15,23,42,.52);
            }

            #pagina-produtos .easygend-produtos-aba{
                min-height:38px;
                padding:0 18px;
                border:0;
                border-radius:10px;
                background:transparent;
                color:#94a3b8;
                font:inherit;
                font-size:13px;
                font-weight:700;
                cursor:pointer;
                transition:.18s ease;
            }

            #pagina-produtos .easygend-produtos-aba:hover{
                color:#e2e8f0;
                background:rgba(255,255,255,.04);
            }

            #pagina-produtos .easygend-produtos-aba.ativa{
                color:#fff;
                background:linear-gradient(135deg,#2563eb,#7c3aed);
                box-shadow:0 8px 24px rgba(79,70,229,.22);
            }

            #pagina-produtos .easygend-produtos-painel[hidden]{
                display:none!important;
            }

            @media (max-width:620px){
                #pagina-produtos .easygend-produtos-abas{
                    width:100%;
                }

                #pagina-produtos .easygend-produtos-aba{
                    flex:1;
                    padding:0 10px;
                }
            }
        `;

        document.head.appendChild(
            estilo
        );
    }


    const el = id => document.getElementById(id);
    const novo = el('botao-novo-produto'), busca = el('busca-produto');
    const money = n => Number(n).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
    const modal = document.createElement('dialog');
    modal.style.cssText='margin:auto;width:min(92vw,430px);max-height:88vh;padding:22px;border:none;border-radius:16px;color:#18243a;background:white';
    modal.innerHTML = `<form style="display:grid;gap:13px" aria-label="Produto">
      <h3 style="color:inherit">Produto</h3>
      <label>Nome<input name="nome" maxlength="120" required></label>
      <label>Preço de venda (R$)<input name="preco_venda" type="text" inputmode="decimal" autocomplete="off" data-decimal required></label>
      <label>Custo (R$)<input name="custo" type="text" inputmode="decimal" autocomplete="off" data-decimal required></label>
      <label>Estoque atual<input name="estoque" type="text" inputmode="decimal" autocomplete="off" data-decimal required></label>
      <label>Estoque mínimo<input name="estoque_minimo" type="text" inputmode="decimal" autocomplete="off" data-decimal required></label>
      <label><input name="ativo" type="checkbox"> Produto ativo</label>
      <p role="alert" style="color:#a32323"></p>
      <div><button type="button">Cancelar</button> <button class="botao-principal-admin" type="submit">Salvar</button></div>
    </form>`;
    document.body.append(modal);
    const form=modal.querySelector('form'), aviso=form.querySelector('p'), salvar=form.querySelector('[type=submit]');
    for(const input of form.querySelectorAll('input:not([type=checkbox])')){
        input.style.cssText='display:block;width:100%;padding:9px;border:1px solid #94a3b8;border-radius:7px;background:white;color:#18243a';
        if(input.hasAttribute('data-decimal')) input.addEventListener('input',()=>{aviso.textContent=''});
    }
    const cancelar=form.querySelector('[type=button]');
    cancelar.style.cssText='padding:10px;color:#334155;background:#edf2fa;border-radius:8px';
    cancelar.onclick=()=>modal.close();
    modal.oncancel=e=>{if(salvar.disabled)e.preventDefault()};
    let dados, loja, atual, versao=0;
    function editar(item={}){
        if(!dados || loja!==obterBarbeariaId()) return;
        atual=item;
        for(const campo of form.querySelectorAll('input')){
            if(campo.type==='checkbox') campo.checked=item.ativo??true;
            else if(campo.hasAttribute('data-decimal')) campo.value=String(item[campo.name]??0).replace('.',',');
            else campo.value=item[campo.name]??'';
        }
        aviso.textContent='';
        modal.showModal();
    }
    const quantidade = n => Number(n).toLocaleString('pt-BR',{maximumFractionDigits:2});
    function desenhar(){
        if(!dados) return;
        const ativos=dados.itens.filter(p=>p.ativo);
        const saldoTotal=ativos.reduce((s,p)=>s+Math.round(Number(p.estoque)*100),0)/100;
        const valores={'total-ativos':ativos.length,'limite-plano':dados.limite,
          'limite-disponivel':Math.max(0,dados.limite-ativos.length),'itens-estoque':quantidade(saldoTotal),
          'estoque-baixo':ativos.filter(p=>p.estoque>0 && p.estoque<=p.estoque_minimo).length,
          'sem-estoque':ativos.filter(p=>p.estoque===0).length};
        for(const [id,v] of Object.entries(valores)) el('produtos-'+id).textContent=v;
        for(const estoque of [false,true]){
            const lista=el(estoque?'lista-estoque-produtos':'lista-produtos-admin');
            lista.replaceChildren();
            const itens=estoque?ativos:dados.itens.filter(p=>p.nome.toLowerCase().includes(busca.value.trim().toLowerCase()));
            if(!itens.length) lista.textContent='Nenhum produto encontrado.';
            for(const p of itens){
                const linha=document.createElement('div'), texto=document.createElement('span'), btn=document.createElement('button');
                linha.style.cssText='display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;padding:14px;border-bottom:1px solid #94a3b846;overflow-wrap:anywhere';
                texto.textContent=p.nome+' · '+(estoque?
                  'Saldo '+quantidade(p.estoque)+' · Mínimo '+quantidade(p.estoque_minimo)+(p.estoque===0?' · Sem estoque':p.estoque<=p.estoque_minimo?' · Estoque baixo':''):
                  money(p.preco_venda)+(p.ativo?'':' · Inativo'));
                btn.type='button';btn.className='botao-principal-admin';btn.textContent=estoque?'Ajustar':'Editar';
                btn.onclick=()=>editar(p);linha.append(texto,btn);lista.append(linha);
            }
        }
    }
    async function carregar(item=null){
        const id=obterBarbeariaId(), seq=++versao;
        if(!item){
            modal.close();dados=null;loja=id;novo.disabled=true;
            pagina.querySelectorAll('strong[id^="produtos-"]').forEach(n=>n.textContent='—');
            for(const key of ['lista-produtos-admin','lista-estoque-produtos']) el(key).textContent='Carregando produtos…';
        }
        if(!id || id!==loja) return;
        try{
            const {data,error}=await supabaseV2.rpc('easygend_produtos_v1',{p_loja:id,p_item:item});
            if(seq!==versao || id!==obterBarbeariaId())return;
            if(error)throw error;
            dados=data;desenhar();novo.disabled=false;
            if(item)modal.close();
        }catch(e){
            if(seq!==versao)return;
            const msg=e.code==='P0001'?e.message:'Não foi possível acessar Produtos. Confira a conexão e a instalação do SQL.';
            if(item) aviso.textContent=msg;
            else for(const key of ['lista-produtos-admin','lista-estoque-produtos']) el(key).textContent=msg;
        }
    }
    form.onsubmit=async e=>{
        e.preventDefault();
        if(salvar.disabled)return;
        const item={...atual,nome:form.elements.nome.value.trim(),ativo:form.elements.ativo.checked};
        if(!item.nome){aviso.textContent='Informe o nome.';return;}
        for(const c of form.querySelectorAll('[data-decimal]')){
            const valor=c.value.trim();
            if(!/^\d{1,10}(?:[.,]\d{1,2})?$/.test(valor)){
                aviso.textContent=c.parentElement.textContent.trim()+' — Use um valor de 0 a 9999999999,99, sem separador de milhar.';
                c.focus();return;
            }
            item[c.name]=Number(valor.replace(',','.'));
        }
        salvar.disabled=cancelar.disabled=true;
        try{await carregar(item)}finally{salvar.disabled=cancelar.disabled=false}
    };
    novo.onclick=()=>editar();
    busca.oninput=desenhar;
    document.addEventListener('admin:pagina-aberta',e=>{if(e.detail?.pagina==='produtos')carregar()});
    document.addEventListener('admin:autenticado',()=>{if(!pagina.hidden)carregar()});
    aplicarEstiloLocal();abrirAba('cadastro');
    if(obterBarbeariaId())carregar();
});
