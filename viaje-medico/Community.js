import React, { useEffect, useState } from 'react';
import { Image, Platform, Pressable, Text, TextInput, View } from 'react-native';
import Icon from './Icon';
import { Button } from './ui';
import { colors, s } from './styles';
import { c } from './community-styles';
import {
  WALL, SIGN_IN, hasWebSession, getSession, getMembers, getLocalNews, getFeed,
  getReplies, setLike, publishPost, publishReply,
} from './community-api';

const views = [['all', 'Feed'], ['forum', 'Posts'], ['news', 'News'], ['members', 'Members']];
const titles = { all: 'Latest activity', forum: 'Member posts', news: 'Mazatlán news', members: 'Members' };
const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'America/Mazatlan' });
const photos = {
  '/static/mazatlan-plazuela-machado.webp': require('./assets/mazatlan-plazuela-machado.webp'),
  '/static/mazatlan-olas-altas.webp': require('./assets/mazatlan-olas-altas.webp'),
};

function appendUnique(existing, added) {
  const known = new Set(existing.map(item => item.id));
  return [...existing, ...added.filter(item => !known.has(item.id))];
}

function Avatar({ name, editorial }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join('').toLocaleUpperCase();
  return <View accessible={false} style={[c.avatar, editorial && c.editorialAvatar]}>
    {initials ? <Text style={[c.initials, editorial && c.editorialInitials]}>{initials}</Text>
      : <Icon name="account" color={colors.accent} size={19} />}
  </View>;
}

function Status({ children, error }) {
  return children ? <Text accessibilityLiveRegion="polite" style={[c.status, error && c.error]}>{children}</Text> : null;
}

function EntryForm({ reply, onPublish, onCancel }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const valid = body.trim().length >= 4 && (reply || title.trim().length >= 4);

  async function submit() {
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      await onPublish(title.trim(), body.trim());
      setTitle('');
      setBody('');
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return <View style={c.form}>
    {!reply ? <TextInput accessibilityLabel="Post title" placeholder="Title" maxLength={120}
      value={title} onChangeText={setTitle} style={c.input} /> : null}
    <TextInput accessibilityLabel={reply ? 'Write a comment' : 'Write a post'}
      placeholder={reply ? 'Write a comment…' : 'Share a question or experience…'}
      multiline maxLength={2400} value={body} onChangeText={setBody} style={[c.input, reply ? c.replyInput : c.postInput]} />
    <Status error>{error}</Status>
    <View style={c.formActions}>
      {onCancel ? <Button variant="secondary" onPress={onCancel} disabled={busy}>Cancel</Button> : null}
      <Button onPress={submit} disabled={!valid || busy}>{busy ? 'Sending…' : reply ? 'Comment' : 'Publish post'}</Button>
    </View>
  </View>;
}

function Composer({ account, canSignIn, signIn, onPublish }) {
  const [expanded, setExpanded] = useState(false);
  return <View style={[c.panel, c.composer]}>
    <View style={c.composerRow}>
      <Avatar name={account?.name || ''} />
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: account ? expanded : undefined }}
        onPress={account ? () => setExpanded(!expanded) : signIn}
        style={({ pressed }) => [c.composeButton, pressed && s.pressed]}>
        <Text style={c.composeLabel}>{account ? 'Share something with the community' :
          canSignIn ? 'Sign in to share a post' : 'Open Growa to share a post'}</Text>
      </Pressable>
    </View>
    {account && expanded ? <EntryForm onPublish={async (title, body) => {
      await onPublish(title, body);
      setExpanded(false);
    }} onCancel={() => setExpanded(false)} /> : null}
  </View>;
}

function Post({ post, account, signIn, open }) {
  const article = post.kind === 'news';
  const [liked, setLiked] = useState(post.activity?.liked ?? false);
  const [likes, setLikes] = useState(post.activity?.likes ?? 0);
  const [replyCount, setReplyCount] = useState(post.activity?.replies ?? 0);
  const [savingLike, setSavingLike] = useState(false);
  const [likeError, setLikeError] = useState('');
  const [expanded, setExpanded] = useState(false);
  const [comments, setComments] = useState(null);
  const [more, setMore] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const photo = photos[post.image];
  const date = new Date(post.created_at);

  async function like() {
    if (!account) return signIn();
    if (savingLike) return;
    setSavingLike(true);
    setLikeError('');
    try {
      const result = await setLike(post.id, !liked);
      setLiked(result.liked);
      setLikes(result.likes);
    } catch (e) {
      setLikeError(e.message);
    } finally {
      setSavingLike(false);
    }
  }

  async function loadReplies(offset = 0) {
    if (loading) return;
    setLoading(true);
    setError('');
    try {
      const { replies, next_offset: next } = await getReplies(post.id, offset);
      setComments(previous => offset ? appendUnique(previous ?? [], replies) : replies);
      setMore(next);
      if (next === null && !offset) setReplyCount(replies.length);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function comment(_, body) {
    const added = await publishReply(post.id, body);
    setComments(previous => appendUnique(previous ?? [], [added]));
    setReplyCount(previous => previous + 1);
  }

  return <View style={c.panel}>
    <View style={c.postBody}>
      <View style={c.byline}>
        <Avatar name={post.author} editorial={article} />
        <View style={c.bylineText}>
          <Text style={c.name}>{post.author}</Text>
          <Text style={s.small}>{Number.isNaN(date.getTime()) ? '' : dateFormat.format(date)}</Text>
        </View>
        <Text style={[c.kind, article && c.newsKind]}>{article ? 'Local news' : 'Member post'}</Text>
      </View>
      <Text accessibilityRole="header" style={c.postTitle}>{post.title}</Text>
      <Text style={c.copy}>{post.body}</Text>
    </View>
    {article ? <>
      {photo ? <Image source={photo} accessibilityLabel={post.alt} style={c.newsPhoto} resizeMode="cover" /> : null}
      {post.url ? <View style={c.newsActions}>
        <Button variant="secondary" icon="external" onPress={() => open(post.url)}>Read original story</Button>
      </View> : null}
    </> : <>
      <View style={c.reactions}>
        <Pressable accessibilityRole="button" accessibilityLabel="Like" accessibilityState={{ selected: liked, disabled: savingLike }}
          disabled={savingLike} onPress={like} style={({ pressed }) => [c.reaction, pressed && s.pressed]}>
          <Text accessible={false} style={c.heart}>{liked ? '♥' : '♡'}</Text>
          <Text style={c.actionText}>{liked ? 'Liked' : 'Like'}{likes > 0 ? ` · ${likes}` : ''}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded }} style={c.reaction} onPress={() => {
          setExpanded(!expanded);
          if (!expanded && !comments) void loadReplies();
        }}>
          <Icon name="community" color={colors.accent} size={17} />
          <Text style={c.actionText}>Comments{replyCount > 0 ? ` · ${replyCount}` : ''}</Text>
        </Pressable>
      </View>
      {likeError ? <View style={c.replyPanel}><Status error>{likeError}</Status></View> : null}
      {expanded ? <View style={c.replyPanel}>
        <Status error={!!error}>{loading ? 'Loading comments…' : error}</Status>
        {comments?.map(reply => <View key={reply.id} style={c.reply}>
          <Avatar name={reply.author} />
          <View style={c.replyBubble}><Text style={c.name}>{reply.author}</Text><Text style={c.copy}>{reply.body}</Text></View>
        </View>)}
        {comments?.length === 0 ? <Status>No comments yet.</Status> : null}
        {!loading && (more !== null || error) ? <Button variant="secondary"
          onPress={() => loadReplies(more ?? 0)}>{error ? 'Try again' : 'More comments'}</Button> : null}
        {comments && (account ? <EntryForm reply onPublish={comment} /> :
          <Button variant="secondary" onPress={signIn}>{hasWebSession() ? 'Sign in to comment' : 'Open Growa to comment'}</Button>)}
      </View> : null}
    </>}
  </View>;
}

function MemberList({ items, busy, error, compact, seeAll }) {
  return <View style={[c.panel, c.members]}>
    <View style={c.membersHead}>
      <Text accessibilityRole="header" style={c.sectionTitle}>Members</Text>
      {compact && items.length > 0 ? <Pressable style={c.textButton} accessibilityRole="button" onPress={seeAll}>
        <Text style={c.actionText}>View all</Text>
      </Pressable> : null}
    </View>
    {busy || error || !items.length ? <Status error={!!error}>
      {busy ? 'Loading members…' : error || 'No public member profiles yet.'}
    </Status> : null}
    {items.slice(0, compact ? 4 : items.length).map(member => <View key={member.id} style={c.member}>
      <Avatar name={member.name} />
      <View style={c.bylineText}>
        <Text style={c.name}>{member.name}</Text>
        <Text style={s.small}>{member.role_label}</Text>
        {member.headline ? <Text style={s.small}>{member.headline}</Text> : null}
      </View>
    </View>)}
  </View>;
}

export default function Community({ open, wide }) {
  const canSignIn = hasWebSession();
  const [view, setView] = useState('all');
  const [account, setAccount] = useState(null);
  const [data, setData] = useState(null);
  const [revision, refresh] = useState(0);
  const [working, setWorking] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    const request = new AbortController();
    const { signal } = request;
    void Promise.allSettled([getFeed('forum', 0, signal), getFeed('news', 0, signal),
      getLocalNews(signal), getMembers(signal), getSession(signal)]).then(([forum, news, local, members, session]) => {
      if (signal.aborted) return;
      const empty = { items: [], next: null };
      setAccount(session.value ?? null);
      setData({
        forum: forum.value ?? empty, news: news.value ?? empty, local: local.value ?? [],
        members: members.value ?? [], memberError: members.status === 'rejected' ? 'Could not load members.' : '',
        forumError: forum.status === 'rejected', newsError: news.status === 'rejected' || local.status === 'rejected',
      });
    });
    return () => request.abort();
  }, [revision]);

  useEffect(() => {
    if (!canSignIn || account || !data) return;
    const controller = new AbortController();
    function check() {
      getSession(controller.signal).then(member => {
        if (member && !controller.signal.aborted) {
          setAccount(member);
          setData(null);
          refresh(value => value + 1);
        }
      }).catch(() => {});
    }
    window.addEventListener('focus', check);
    return () => { controller.abort(); window.removeEventListener('focus', check); };
  }, [canSignIn, account, data]);

  function signIn() {
    if (!canSignIn) return open(WALL);
    if (Platform.OS === 'web' && window.top === window) window.location.assign(SIGN_IN);
    else open(SIGN_IN);
  }

  async function loadMore(kind) {
    if (working || !data || data[kind].next === null) return;
    setWorking(kind);
    setNotice('');
    try {
      const page = await getFeed(kind, data[kind].next);
      setData(previous => ({
        ...previous, [kind]: { items: appendUnique(previous[kind].items, page.items), next: page.next },
      }));
    } catch (e) {
      setNotice(e.message);
    } finally {
      setWorking('');
    }
  }

  async function publish(title, body) {
    const post = await publishPost(title, body);
    setData(previous => ({
      ...previous, forum: { ...previous.forum, items: appendUnique([{ ...post, kind: 'forum' }], previous.forum.items) },
    }));
    setView('forum');
    setNotice('Post published.');
  }

  const showPosts = view === 'all' || view === 'forum';
  const showNews = view === 'all' || view === 'news';
  const feed = data ? [
    ...(showPosts ? data.forum.items : []), ...(showNews ? [...data.news.items, ...data.local] : []),
  ].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at)) : [];
  const hasError = data && (showPosts && data.forumError || showNews && data.newsError);
  const memberList = <MemberList items={data?.members ?? []} busy={!data} error={data?.memberError}
    compact={view !== 'members'} seeAll={() => setView('members')} />;

  return <>
    <View style={[c.cover, wide && c.coverWide]}>
      <View style={c.coverText}>
        <Text accessibilityRole="header" style={c.coverTitle}>Mazatlán Community</Text>
        <Text style={s.muted}>Local news and conversations with Growa members.</Text>
      </View>
      <Image source={photos['/static/mazatlan-plazuela-machado.webp']} accessibilityLabel="Plazuela Machado, Mazatlán"
        style={[c.coverPhoto, wide && c.coverPhotoWide]} resizeMode="cover" />
    </View>
    <View style={c.tabs}>
      {views.map(([key, label]) => <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: view === key }}
        onPress={() => { setView(key); setNotice(''); }} style={[c.tab, view === key && c.activeTab]}>
        <Text style={[c.tabLabel, view === key && c.activeLabel]}>{label}</Text>
      </Pressable>)}
    </View>
    <View style={[c.layout, wide && view !== 'members' && c.layoutWide]}>
      <View style={c.main}>
        {view === 'members' ? memberList : <>
          {showPosts && data ? <Composer account={account} canSignIn={canSignIn} signIn={signIn} onPublish={publish} /> : null}
          <View style={c.feedHead}>
            <Text accessibilityRole="header" style={c.sectionTitle}>{titles[view]}</Text>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: !data || !!working }} disabled={!data || !!working}
              onPress={() => { setData(null); setNotice(''); refresh(value => value + 1); }} style={c.textButton}>
              <Text style={c.actionText}>Refresh</Text>
            </Pressable>
          </View>
          <Status>{notice}</Status>
          {!data ? <Status>Loading community…</Status> : null}
          {hasError ? <Status error>Some activity could not be loaded. Use Refresh to try again.</Status> : null}
          {data && !hasError && feed.length === 0 ? <Status>{showPosts ? 'No member posts yet.' : 'No news yet.'}</Status> : null}
          {feed.map(post => <Post key={post.id} post={post} account={account} signIn={signIn} open={open} />)}
          <View style={c.more}>
            {showPosts && data?.forum.next != null ? <Button variant="secondary" disabled={!!working}
              onPress={() => loadMore('forum')}>{working === 'forum' ? 'Loading…' : 'More posts'}</Button> : null}
            {showNews && data?.news.next != null ? <Button variant="secondary" disabled={!!working}
              onPress={() => loadMore('news')}>{working === 'news' ? 'Loading…' : 'More news'}</Button> : null}
          </View>
        </>}
      </View>
      {wide && view !== 'members' ? <View style={c.sidebar}>{memberList}</View> : null}
    </View>
  </>;
}
