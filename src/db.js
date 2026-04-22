import { supabase } from './supabase'

export async function loadAllData(userId) {
  const [{ data: months, error: me }, { data: txns, error: te }, { data: port, error: pe }] =
    await Promise.all([
      supabase.from('months').select('*').eq('user_id', userId).order('month_key'),
      supabase.from('transactions').select('*').eq('user_id', userId),
      supabase.from('portfolio').select('*').eq('user_id', userId),
    ])

  if (me || te || pe) throw me || te || pe

  return (months || []).map(m => ({
    month: m.month_name,
    key:   m.month_key,
    transactions: (txns || [])
      .filter(t => t.month_key === m.month_key)
      .map(t => ({
        id:          t.id,
        date:        t.date,
        amount:      Number(t.amount),
        description: t.description,
        category:    t.category,
        fixGroup:    t.fix_group,
      })),
    portfolio: (port || [])
      .filter(p => p.month_key === m.month_key)
      .map(p => ({
        id:           p.id,
        name:         p.name,
        broker:       p.broker,
        type:         p.type,
        shares:       Number(p.shares),
        buyPrice:     Number(p.buy_price),
        currentPrice: Number(p.current_price),
      })),
  }))
}

export async function saveTransactions(userId, monthKey, transactions) {
  await supabase.from('transactions').delete().eq('user_id', userId).eq('month_key', monthKey)
  if (!transactions.length) return
  const { error } = await supabase.from('transactions').insert(
    transactions.map(t => ({
      user_id:     userId,
      month_key:   monthKey,
      date:        t.date,
      amount:      t.amount,
      description: t.description,
      category:    t.category,
      fix_group:   t.fixGroup ?? null,
    }))
  )
  if (error) throw error
}

export async function savePortfolio(userId, monthKey, portfolio) {
  await supabase.from('portfolio').delete().eq('user_id', userId).eq('month_key', monthKey)
  if (!portfolio.length) return
  const { error } = await supabase.from('portfolio').insert(
    portfolio.map(p => ({
      user_id:       userId,
      month_key:     monthKey,
      name:          p.name,
      broker:        p.broker,
      type:          p.type,
      shares:        p.shares,
      buy_price:     p.buyPrice,
      current_price: p.currentPrice,
    }))
  )
  if (error) throw error
}

export async function createMonth(userId, monthKey, monthName) {
  const { error } = await supabase.from('months')
    .insert({ user_id: userId, month_key: monthKey, month_name: monthName })
  if (error && error.code !== '23505') throw error
}
