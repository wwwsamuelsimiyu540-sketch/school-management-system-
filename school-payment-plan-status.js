/* Read-only school subscription status on the administrator dashboard. */
(function () {
  const originalRender = window.render;
  if (typeof originalRender !== 'function') return;
  const escText = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const dateLabel = v => v ? escText(String(v).slice(0,10)) : 'Not set';
  const statusLabel = v => ({trial:'Trial',active:'Active',pending:'Pending',past_due:'Past due',cancelled:'Cancelled',suspended:'Suspended'}[v] || v || 'Unknown');
  async function loadSummary(root) {
    try {
      const result = await sb.rpc('school_admin_subscription_summary');
      if (!root.isConnected) return;
      if (result.error) throw result.error;
      const rows = result.data || [];
      if (!rows.length) {
        root.innerHTML = '<h2>Payment plan status</h2><p>No subscription has been assigned to this school yet. Contact the developer for plan details.</p>';
        return;
      }
      const p = rows[0], status = String(p.status || '').toLowerCase();
      const end = p.ends_at ? String(p.ends_at).slice(0,10) : null;
      const today = new Date().toLocaleDateString('en-CA', {timeZone:'Africa/Nairobi',year:'numeric',month:'2-digit',day:'2-digit'});
      const days = end ? Math.round((Date.parse(end+'T00:00:00Z')-Date.parse(today+'T00:00:00Z'))/86400000) : null;
      const expired = days !== null && days < 0 && (status === 'trial' || status === 'active');
      const effective = expired ? 'Expired' : statusLabel(status);
      const amount = p.amount_kes == null ? 'Not set' : 'KES '+Number(p.amount_kes).toLocaleString('en-KE');
      root.innerHTML = '<h2>Payment plan status</h2><div class="stats">'+
        '<div><strong>'+escText(p.plan_name || 'Not set')+'</strong><small>Current plan</small></div>'+
        '<div><strong>'+escText(effective)+'</strong><small>Subscription status</small></div>'+
        '<div><strong>'+escText(amount)+'</strong><small>Plan amount</small></div>'+
        '<div><strong>'+dateLabel(end)+'</strong><small>End date</small></div></div>'+
        (days !== null && (status==='trial'||status==='active') ? '<p>'+(expired?'Renewal required.':days===0?'Plan ends today.':days+' days remaining.')+'</p>' : '')+
        '<p class="muted">Billing cycle: '+escText(p.billing_cycle || 'Not set')+'. Contact the developer to renew or change your plan.</p>'+
        '<details><summary>Subscription records</summary>'+rows.map(r=>'<p>'+escText(r.plan_name || 'Plan')+' — '+escText(statusLabel(r.status))+' · Ends '+dateLabel(r.ends_at)+'</p>').join('')+'</details>';
    } catch (e) {
      if (root.isConnected) root.innerHTML='<h2>Payment plan status</h2><p>Subscription status could not be loaded. Please contact the developer or try again later.</p>';
    }
  }
  window.render = function () {
    const html = originalRender.apply(this, arguments);
    if (typeof profile === 'undefined' || profile.role !== 'administrator' || page !== 'Dashboard') return html;
    setTimeout(function () {
      const root = document.getElementById('schoolPaymentPlanStatus');
      if (root) loadSummary(root);
    }, 0);
    return '<section class="panel" id="schoolPaymentPlanStatus"><h2>Payment plan status</h2><p>Loading subscription…</p></section>'+html;
  };
})();
