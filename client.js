window.__ModuleLoader__.load({
  id:'@xyzhhhh2077/dsh-relay',
  factory(require) {
    const {createElement:h,useState,useRef,useEffect} = require('react')
    const ns='local-dsh-relay'
    const labels={
      zh:{title:'远端接力',send:'发送当前对话',inbox:'接收箱',close:'关闭',refresh:'刷新',host:'OpenSSH 主机别名',alias:'例如 lab',other:'手动填写…',
        review:'发送本次会话的用户与助手文字，不含附件和工具记录。已排除隐藏项、依赖和常见密钥文件，不按 .gitignore 筛选。请核对聊天和文件内容是否可分享。',
        all:'全选',none:'清空',chosen:'已选',skipped:'排除项',messages:'条文字消息',submit:'一键发送到',chatOnly:'只发文字',
        wait:'正在读取…',sending:'正在发送，最多等待两分钟：',receiving:'正在创建工作区和会话…',done:'已发送。在目标 DSH 打开或新建任意会话，点顶部「远端接力 → 接收箱」，核对下方编号并接收。',
        signed:'签名包已上传，等待 VPS 导入。用 DSH Go 连接该服务器，刷新工作区，打开「远端接力 · 编号」。若未出现，请检查服务器端插件是否已加载。',SIGN:'接力包签名失败，未上传。请检查 OpenSSH 和签名配对。',
        check:'仅接收你自己发送的包。请核对发送端编号。接收后会在新目录创建项目和会话，不覆盖当前工作区。',
        accept:'接收并打开',empty:'暂无接力包。确认 SFTP 登录用户与这台 DSH 的运行用户一致。',
        open:'打开新会话',saved:'已导入到',retained:'已导入，但原包未清理，请勿重复接收。',
        BUSY:'请等当前任务结束后刷新。',REMOTE:'仅支持从本机工作区发送。',EMPTY:'当前会话还没有可发送的文字。',CHANGED:'会话或文件已变化，请刷新后重新勾选。',
        ROOT:'请在具体项目目录操作，不能发送整个主目录或磁盘。',HISTORY:'文字历史须以用户消息开始，最多 5000 条、2 MiB。',COUNT:'项目过大，请切换到更小的工作目录（最多 2000 个候选文件）。',
        SELECTION:'文件选择已失效，请刷新。',SIZE:'已选文件超过 32 MiB，请减少选择。',ALIAS:'使用已配置的 SSH 别名，不要填密码、端口或命令。',
        INSTALL:'找不到 sftp，请安装 OpenSSH 客户端并检查 PATH。',TRUST:'主机身份未验证。请先在终端核对 SSH 指纹。',DENIED:'请检查 SSH 密钥登录和远端主目录写权限。',SFTP:'传输未确认，请先检查接收箱，再检查别名、网络与 SFTP 登录。',
        LOCK:'正在接收或上次接收中断，请先检查远端项目。',INVALID:'接力包无效或损坏，请重新发送。',OWNER:'只有主机所有者可操作。',FAILED:'操作未确认。请检查工作区和权限，刷新后核对是否已导入。'},
      en:{title:'Remote handoff',send:'Send this chat',inbox:'Inbox',close:'Close',refresh:'Refresh',host:'OpenSSH host alias',alias:'e.g. lab',other:'Enter manually…',
        signed:'Signed upload complete; import pending. Connect DSH Go to the VPS and refresh workspaces. Look for the following code. If missing, check the server plugin.',SIGN:'Signing failed; not sent. Check OpenSSH and pairing.',
        review:'Includes user and assistant text, not attachments or tool logs. Hidden items, dependencies and common key files are excluded. Git ignore rules are not applied. Review chat and files for secrets.',
        all:'Select all',none:'Clear',chosen:'Selected',skipped:'Excluded',messages:'text messages',submit:'Send to',chatOnly:'Text only',wait:'Loading…',sending:'Sending (two-minute timeout): ',receiving:'Creating workspace and session…',
        done:'Sent. Open Remote handoff → Inbox in DSH on the destination and match this code.',check:'Accept only your own transfers. Match the sender’s code. Import creates a new project and session without overwriting this workspace.',accept:'Accept and open',empty:'No transfers. Make sure SFTP and DSH use the same home directory.',open:'Open new session',saved:'Imported into',retained:'Already imported. The parcel remains; do not import twice.',
        BUSY:'Refresh when the task has finished.',REMOTE:'Send from a local workspace only.',EMPTY:'No chat text to send yet.',CHANGED:'Chat or files changed. Refresh and select again.',ROOT:'Choose a project, not the home or drive root.',HISTORY:'Start with a user message. Limit: 5,000 messages / 2 MiB.',COUNT:'Use a smaller project (up to 2,000 files).',SELECTION:'Selection expired. Refresh.',SIZE:'Reduce selection to 32 MiB.',ALIAS:'Use an SSH host alias, not a password, port or command.',INSTALL:'Install OpenSSH and check PATH for sftp.',TRUST:'Verify the SSH host key in your terminal first.',DENIED:'Check SSH key login and home directory permissions.',SFTP:'Transfer not confirmed. Check the inbox, network and SFTP alias.',LOCK:'Import in progress or interrupted. Inspect the new project first.',INVALID:'Invalid parcel. Send again.',OWNER:'Host owner only.',FAILED:'Could not confirm. Check workspace access and refresh before retrying.'}
    }
    const css=`
      .relay-button,.relay-panel{font:inherit;color:var(--dsw-alias-label-primary);-webkit-app-region:no-drag;app-region:no-drag}
      .relay-button,.relay-panel button{cursor:pointer;background:transparent;border:0;border-radius:8px;padding:5px 9px;font-size:13px;color:inherit;white-space:nowrap}
      .relay-button:hover,.relay-panel button:hover,.relay-panel button[aria-pressed=true]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary)}
      .relay-panel{position:fixed;inset:0;margin:auto;width:min(560px,92vw);max-height:88dvh;overflow:auto;box-sizing:border-box;border:1px solid var(--dsw-alias-border-l1);border-radius:16px;background:var(--dsw-alias-bg-overlay);padding:20px;white-space:normal;text-align:start;font-size:14px;line-height:1.55;user-select:text;overflow-wrap:anywhere}
      .relay-panel::backdrop{background:color-mix(in srgb,var(--dsw-alias-label-primary) 22%,transparent)}
      .relay-panel p{margin:10px 0;color:var(--dsw-alias-label-secondary);font-size:13px}
      .relay-panel .row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0}
      .relay-panel .grow{flex:1;min-width:0}.relay-panel .list{max-height:32dvh;overflow:auto;overscroll-behavior:contain;border-block:1px solid var(--dsw-alias-border-l1)}
      .relay-panel .list label{display:flex;gap:8px;align-items:center;cursor:pointer;padding:5px 0;font-size:13px}
      .relay-panel input[type=text],.relay-panel select{min-width:0;flex:1;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l2);border-radius:8px;padding:7px;color:inherit}
      .relay-panel button.primary{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base);padding:8px 12px}.relay-panel button:disabled{opacity:.5;cursor:default}
      .relay-panel [role=alert]{color:var(--dsw-alias-state-error-primary)}.relay-panel progress{width:100%;accent-color:var(--dsw-alias-brand-primary)}
    `
    const size=n=>n<1024?n+' B':n<1048576?Math.ceil(n/1024)+' KiB':(n/1048576).toFixed(1)+' MiB'
    function Panel({ctx,t,sessionId}) {
      const dialog=useRef(null), pending=useRef(false)
      const [tab,setTab]=useState('preview'), [busy,setBusy]=useState(false), [error,setError]=useState('')
      const [view,setView]=useState(null), [chosen,select]=useState(new Set()), [host,setHost]=useState('')
      const [result,setResult]=useState(null)
      const [custom,setCustom]=useState(false)
      useEffect(()=>()=>{dialog.current?.close()},[])
      const alias=host.trim()
      const valid=/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(alias)
      const files=view?.files || []
      const total=files.reduce((s,f)=>s+(chosen.has(f.name)?f.size:0),0)
      async function run(req) {
        if(pending.current)return
        pending.current=true;setBusy(req.action);setError('');setResult(null)
        const loading=['preview','inbox'].includes(req.action)
        if(loading){setTab(req.action);setView(null);select(new Set())}
        try {
          const response=await ctx.remote.commands.execute(sessionId,'/dsh-relay '+JSON.stringify(req),[])
          const reply=response?.ok && response.value?.result
          if(reply?.kind!=='success')throw Error(reply?.text||'FAILED')
          const data=JSON.parse(reply.text)
          if(loading){
            if(req.action==='preview') {
              setHost(data.preferred)
              setCustom(!data.preferred)
            }
            setView(data)
          }
          else {
            setResult(data);setView(null)
            if(data.sessionId && !data.retained && dialog.current?.open) ctx.uiWorkspace.openSession(data.sessionId)
          }
        } catch(e){setError(Object.hasOwn(labels.en,e.message)?e.message:'FAILED')}
        finally {pending.current=false;setBusy(false)}
      }
      const button=(label,fn,opts={})=>h('button',{type:'button',onClick:fn,disabled:!!busy,...opts},label)
      const row=(...items)=>h('div',{className:'row'},...items)
      const grow=text=>h('span',{className:'grow'},text)
      const load=action=>()=>run({action})
      function sending(){
        return h('section',null,
          h('p',null,t('review')),
          h('label',{className:'row'},t('host'),h('select',{value:custom?'':host,disabled:!!busy,onChange:e=>{setHost(e.target.value);setCustom(!e.target.value)}},
            view.aliases.map(a=>h('option',{key:a,value:a},a)),h('option',{value:''},t('other')))),
          custom&&row(h('input',{type:'text','aria-label':t('host'),placeholder:t('alias'),autoComplete:'off',value:host,disabled:!!busy,onChange:e=>setHost(e.target.value)})),
          alias&&!valid&&h('p',{role:'alert'},t('ALIAS')),
          h('strong',null,view.root),
          row(grow(`${view.count} ${t('messages')} · ${t('skipped')} ${view.skipped}`),button(t('all'),()=>select(new Set(files.map(f=>f.name)))),button(t('none'),()=>select(new Set()))),
          h('div',{className:'list'},files.map(f=>h('label',{key:f.name},h('input',{type:'checkbox',disabled:busy,checked:chosen.has(f.name),onChange:e=>{const next=new Set(chosen);if(e.target.checked)next.add(f.name);else next.delete(f.name);select(next)}}),grow(f.name),h('small',null,size(f.size))))),
          total>33554432&&h('p',{role:'alert'},t('SIZE')),
          row(grow(chosen.size?`${t('chosen')} ${chosen.size}/${files.length} · ${size(total)}`:t('chatOnly')),
            button(t('submit')+' '+(valid?alias:'…'),()=>run({action:'send',alias,id:view.id,files:[...chosen],confirm:true}),{className:'primary',disabled:busy||!valid||total>33554432})))
      }
      return h('div',null,h('style',null,css),
        button('⇄ '+t('title'),()=>{dialog.current.showModal();run({action:'inbox'})},{className:'relay-button',title:t('title'),'aria-haspopup':'dialog'}),
        h('dialog',{className:'relay-panel',ref:dialog,'aria-label':t('title'),onCancel:e=>{if(busy)e.preventDefault()}},
          row(grow(h('strong',null,t('title'))),button(t('close'),()=>dialog.current.close())),
          row(button(t('send'),load('preview'),{'aria-pressed':tab==='preview'}),button(t('inbox'),load('inbox'),{'aria-pressed':tab==='inbox'}),grow(''),button(t('refresh'),load(tab))),
          busy&&h('div',{role:'status'},busy==='send'?t('sending')+alias:busy==='receive'?t('receiving'):t('wait'),h('progress',{'aria-label':t('wait')})),error&&h('p',{role:'alert'},t(error)),
          view&&tab==='preview'&&sending(),
          view&&tab==='inbox'&&h('section',null,h('p',null,t(view.length?'check':'empty')),view.map(item=>h('div',{key:item.id,className:'row'},grow(h('span',null,h('strong',null,item.id.slice(0,12)),h('br'),new Date(item.time).toLocaleString()+' · '+size(item.size))),button(t('accept'),()=>run({action:'receive',id:item.id,confirm:true}),{className:'primary'})))),
          result&&h('section',{role:'status'},result.sessionId?h('div',null,t(result.retained?'retained':'saved'),' ',result.cwd,button(t('open'),()=>ctx.uiWorkspace.openSession(result.sessionId))):h('div',null,h('p',null,t(result.auto?'signed':'done')),h('strong',null,result.id.slice(0,12))))))
    }
    return {inject:['slots','locale','remote','remote.commands','uiWorkspace'],apply(ctx){
      ctx.effect(()=>ctx.locale.register(ns,labels))
      const name='conversation.session.header.utilities'
      ctx.slots.inject(name,()=>ctx.slots.register({name,id:ns,order:-4,locale:ns},props=>h(Panel,{ctx,t:ctx.locale.bind(ns),sessionId:props.sessionId,key:props.sessionId})))
      const cmd='conversation.chat.commandview'
      ctx.slots.inject(cmd,()=>ctx.slots.register({name:cmd,key:'dsh-relay'},()=>null))
    }}
  }
})
