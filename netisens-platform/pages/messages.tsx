import { useEffect, useState, useRef } from 'react'
import Layout from '@/components/Layout'
import { useAuth } from '@/pages/_app'
import { supabase, type Profile } from '@/lib/supabase'
import { formatDistanceToNow } from 'date-fns'
import { Send, Search, MessageSquare } from 'lucide-react'
import toast from 'react-hot-toast'

type Message = {
  id: string
  sender_id: string
  receiver_id: string
  content: string
  read: boolean
  created_at: string
}

export default function Messages() {
  const { profile } = useAuth()
  const [contacts, setContacts] = useState<Profile[]>([])
  const [selectedContact, setSelectedContact] = useState<Profile | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [newMsg, setNewMsg] = useState('')
  const [search, setSearch] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const [unreadMap, setUnreadMap] = useState<Record<string, number>>({})
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!profile) return
    loadContacts()
  }, [profile])

  useEffect(() => {
    if (!selectedContact || !profile) return
    loadMessages()
    // Filter the realtime channel to only messages where I'm a participant.
    const sub = supabase
      .channel(`msgs-${profile.id}-${selectedContact.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `or(sender_id.eq.${profile.id},receiver_id.eq.${profile.id})`,
        },
        loadMessages
      )
      .subscribe()
    return () => { supabase.removeChannel(sub) }
  }, [selectedContact?.id, profile?.id])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const loadContacts = async () => {
    if (!profile) return
    try {
      if (profile.role === 'instructor') {
        const { data: cls, error: clsErr } = await supabase
          .from('classes').select('id').eq('instructor_id', profile.id).maybeSingle()
        if (clsErr) throw clsErr
        if (!cls) { setContacts([]); await loadUnreads(); return }
        const { data, error } = await supabase
          .from('profiles').select('*').eq('role', 'student').eq('class_id', cls.id)
          .order('full_name').limit(200)
        if (error) throw error
        setContacts(data || [])
      } else if (profile.class_id) {
        // Get classmates (excluding self) AND the class instructor (instructor may have class_id null).
        const [{ data: classmates, error: clsErr }, { data: cls, error: classErr }] = await Promise.all([
          supabase.from('profiles').select('*')
            .eq('class_id', profile.class_id)
            .neq('id', profile.id)
            .order('full_name')
            .limit(200),
          supabase.from('classes').select('instructor_id').eq('id', profile.class_id).maybeSingle(),
        ])
        if (clsErr) throw clsErr
        if (classErr) throw classErr
        let list: Profile[] = classmates || []
        if (cls) {
          const { data: inst, error: instErr } = await supabase
            .from('profiles').select('*').eq('id', cls.instructor_id).maybeSingle()
          if (instErr) throw instErr
          if (inst && !list.find(c => c.id === inst.id)) list = [inst, ...list]
        }
        setContacts(list)
      } else {
        setContacts([])
      }
    } catch (e: any) {
      toast.error('Failed to load contacts: ' + (e?.message ?? 'unknown error'))
    } finally {
      await loadUnreads()
    }
  }

  const loadUnreads = async () => {
    if (!profile) return
    const { data, error } = await supabase
      .from('messages')
      .select('sender_id')
      .eq('receiver_id', profile.id)
      .eq('read', false)
      .limit(500)
    if (error) { console.warn('loadUnreads:', error.message); return }
    const map: Record<string, number> = {}
    data?.forEach(m => { map[m.sender_id] = (map[m.sender_id] || 0) + 1 })
    setUnreadMap(map)
  }

  const loadMessages = async () => {
    if (!selectedContact || !profile) return
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .or(`and(sender_id.eq.${profile.id},receiver_id.eq.${selectedContact.id}),and(sender_id.eq.${selectedContact.id},receiver_id.eq.${profile.id})`)
      .order('created_at', { ascending: true })
      .limit(500)
    if (error) { toast.error('Failed to load messages'); return }
    setMessages(data || [])

    // Only mark as read if there are actually unread messages from this contact.
    const hadUnread = (data || []).some(m => m.receiver_id === profile.id && !m.read)
    if (hadUnread) {
      await supabase.from('messages')
        .update({ read: true })
        .eq('sender_id', selectedContact.id)
        .eq('receiver_id', profile.id)
        .eq('read', false)
      loadUnreads()
    }
  }

  const sendMessage = async () => {
    if (!newMsg.trim() || !selectedContact || !profile) return
    setSending(true)
    try {
      const { error } = await supabase.from('messages').insert({
        sender_id: profile.id,
        receiver_id: selectedContact.id,
        content: newMsg,
      })
      if (error) { toast.error('Failed to send'); return }
      // Notify the recipient (link omitted to keep notification list clean).
      await supabase.from('notifications').insert({
        user_id: selectedContact.id,
        message: `New message from ${profile.full_name}`,
        link: '/messages',
      })
      setNewMsg('')
    } catch (e: any) {
      toast.error('Send failed: ' + (e?.message ?? 'unknown error'))
    } finally {
      setSending(false)
    }
  }

  const filteredContacts = contacts.filter(c =>
    !search || c.full_name.toLowerCase().includes(search.toLowerCase())
  )

  return (
    <Layout title="Messages">
      <h1 className="text-2xl font-display font-bold text-white mb-6">Messages</h1>

      <div className="card flex overflow-hidden" style={{ height: '70vh' }}>
        {/* Contact list */}
        <div className="w-64 border-r border-border flex flex-col flex-shrink-0">
          <div className="p-3 border-b border-border">
            <div className="relative">
              <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" aria-hidden="true" />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search..."
                aria-label="Search contacts"
                className="w-full bg-surface border border-border rounded-lg pl-8 pr-3 py-1.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-primary-500"
              />
            </div>
          </div>
          <div className="flex-1 overflow-y-auto" role="listbox" aria-label="Contacts">
            {filteredContacts.map(contact => (
              <button
                key={contact.id}
                onClick={() => setSelectedContact(contact)}
                role="option"
                aria-selected={selectedContact?.id === contact.id}
                className={`w-full flex items-center gap-3 px-3 py-3 border-b border-border/30 text-left hover:bg-white/3 transition-colors ${
                  selectedContact?.id === contact.id ? 'bg-primary-600/10' : ''
                }`}
              >
                <div className="relative">
                  <div className="w-9 h-9 rounded-full bg-primary-700 flex items-center justify-center text-sm text-white font-medium flex-shrink-0">
                    {contact.full_name?.charAt(0).toUpperCase() ?? '?'}
                  </div>
                  {unreadMap[contact.id] > 0 && (
                    <span
                      className="absolute -top-1 -right-1 w-4 h-4 bg-primary-600 rounded-full text-xs text-white flex items-center justify-center"
                      aria-label={`${unreadMap[contact.id]} unread`}
                    >
                      {unreadMap[contact.id]}
                    </span>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-white truncate">{contact.full_name}</div>
                  <div className="text-xs text-slate-500 capitalize">{contact.role}</div>
                </div>
              </button>
            ))}
            {filteredContacts.length === 0 && (
              <div className="p-4 text-center text-xs text-slate-600">No contacts found</div>
            )}
          </div>
        </div>

        {/* Chat area */}
        <div className="flex-1 flex flex-col">
          {selectedContact ? (
            <>
              {/* Header */}
              <div className="p-4 border-b border-border flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-primary-700 flex items-center justify-center text-sm text-white font-medium">
                  {selectedContact.full_name?.charAt(0).toUpperCase() ?? '?'}
                </div>
                <div>
                  <div className="font-medium text-white text-sm">{selectedContact.full_name}</div>
                  <div className="text-xs text-slate-500 capitalize">{selectedContact.role}</div>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.length === 0 && (
                  <div className="text-center py-8 text-slate-500 text-sm">
                    Start a conversation with {selectedContact.full_name}
                  </div>
                )}
                {messages.map(msg => {
                  const isMe = msg.sender_id === profile?.id
                  return (
                    <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm ${
                        isMe
                          ? 'bg-primary-600 text-white rounded-br-sm'
                          : 'bg-surface border border-border text-slate-200 rounded-bl-sm'
                      }`}>
                        <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                        <p className={`text-xs mt-1 ${isMe ? 'text-primary-200' : 'text-slate-600'}`}>
                          {formatDistanceToNow(new Date(msg.created_at), { addSuffix: true })}
                        </p>
                      </div>
                    </div>
                  )
                })}
                <div ref={bottomRef} />
              </div>

              {/* Input */}
              <div className="p-3 border-t border-border flex gap-2 items-end">
                <textarea
                  value={newMsg}
                  onChange={e => setNewMsg(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      sendMessage()
                    }
                  }}
                  placeholder={`Message ${selectedContact.full_name}... (Enter to send, Shift+Enter for newline)`}
                  aria-label="Message text"
                  rows={1}
                  className="flex-1 bg-surface border border-border rounded-lg px-3 py-2 text-white placeholder-slate-600 text-sm focus:outline-none focus:border-primary-500 resize-none max-h-32"
                />
                <button
                  onClick={sendMessage}
                  disabled={sending || !newMsg.trim()}
                  className="bg-primary-600 hover:bg-primary-700 disabled:opacity-50 text-white p-2 rounded-lg transition-colors flex-shrink-0"
                  aria-label="Send message"
                >
                  <Send size={16} aria-hidden="true" />
                </button>
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center">
              <div className="text-center">
                <MessageSquare size={32} className="text-slate-700 mx-auto mb-2" aria-hidden="true" />
                <p className="text-slate-500 text-sm">Select a contact to start messaging</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </Layout>
  )
}
