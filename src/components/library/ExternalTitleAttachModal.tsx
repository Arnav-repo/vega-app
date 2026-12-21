import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  Image,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
  findNodeHandle,
} from 'react-native';
import {useStreamingInstalledProviders} from '../../lib/hooks/useVisibleProviders';
import {
  externalServiceLabel,
  type ExternalItemAttachment,
  type ExternalListRouteContext,
} from '../../lib/library/externalListTypes';
import {matchesLibraryQuery, splitLibrarySearchQuery} from '../../lib/library/search';
import type {LocalTitle} from '../../lib/localContent/model';
import type {Post} from '../../lib/providers/types';
import {runProviderSearches} from '../../lib/search/runProviderSearches';
import {providerManager} from '../../lib/services/ProviderManager';
import type {ProviderExtension} from '../../lib/storage/extensionStorage';
import {isTV} from '../../lib/tv';
import {useTVFocusBorderColor} from '../../lib/tv/useTVFocusBorderColor';
import useContentStore from '../../lib/zustand/contentStore';
import useLocalContentStore from '../../lib/zustand/localContentStore';
import {useM3Colors} from '../../theme/M3PaletteContext';
import ProviderIcon from '../ProviderIcon';
import {TVFocusable, TVFocusGuide} from '../tv';
import TVTextField from '../tv/TVTextField';
import LoadingIndicator from '../ui/LoadingIndicator';
import AppText from '../ui/Text';
import ExternalTitleLocalPicker from './ExternalTitleLocalPicker';
import ExternalTitleProviderSearch, {
  titleSuggestions,
} from './ExternalTitleProviderSearch';

interface ExternalTitleAttachModalProps {
  visible: boolean;
  item?: ExternalListRouteContext;
  currentAttachment?: ExternalItemAttachment;
  onAttach: (attachment: Omit<ExternalItemAttachment, 'attachedAt'>) => void;
  onImportLocalFolder: (item: ExternalListRouteContext) => void;
  onClose: () => void;
}

type ModalView = 'sources' | 'local-existing' | 'search';

type ProviderFetchState = {
  status: 'loading' | 'done' | 'error';
  posts: Post[];
  error?: string;
};

const MAX_INLINE_POSTS_PER_PROVIDER = 5;

function buildSummaryLine(item: ExternalListRouteContext): string {
  const parts: string[] = [item.kind === 'movie' ? 'Movie' : 'Series'];
  if (item.year) parts.push(String(item.year));
  if (item.status) parts.push(item.status);
  if (item.progress !== undefined) {
    parts.push(
      item.totalEpisodes ? `${item.progress}/${item.totalEpisodes} ep` : `${item.progress} ep`,
    );
  }
  if (item.rating) parts.push(`★ ${item.rating.toFixed(1)}`);
  return parts.join(' · ');
}

const ExternalTitleAttachModal = ({
  visible,
  item,
  currentAttachment,
  onAttach,
  onImportLocalFolder,
  onClose,
}: ExternalTitleAttachModalProps) => {
  const colors = useM3Colors();
  const focusBorderColor = useTVFocusBorderColor();
  const {width: screenWidth, height: screenHeight} = useWindowDimensions();
  const visibleProviders = useStreamingInstalledProviders();
  const activeProviderValue = useContentStore(state => state.provider?.value);
  const localTitles = useLocalContentStore(state => state.titles);

  const [view, setView] = useState<ModalView>('sources');
  const [selectedProvider, setSelectedProvider] = useState<ProviderExtension>();
  const [searchQuery, setSearchQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [searchAttempt, setSearchAttempt] = useState(0);
  const [showEmptyProviders, setShowEmptyProviders] = useState(false);
  const [providerStates, setProviderStates] = useState<Record<string, ProviderFetchState>>({});
  const abortRef = useRef<AbortController | null>(null);

  const closeRef = useRef<View | null>(null);
  const [closeHandle, setCloseHandle] = useState<number | null>(null);
  const setCloseNodeRef = useCallback((node: View | null) => {
    closeRef.current = node;
    if (!isTV) return;
    const h = node ? findNodeHandle(node) : null;
    setCloseHandle(prev => (prev === h ? prev : h));
  }, []);

  const providersKey = visibleProviders.map(p => p.value).sort().join('|');
  const orderedProviders = useMemo(
    () => [
      ...visibleProviders.filter(p => p.value === activeProviderValue),
      ...visibleProviders.filter(p => p.value !== activeProviderValue),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [providersKey, activeProviderValue],
  );

  const sortedLocalTitles = useMemo(() => {
    if (!item) return localTitles;
    const tokens = splitLibrarySearchQuery(item.title);
    const altTokens = item.altTitle ? splitLibrarySearchQuery(item.altTitle) : [];
    const matchesItem = (t: LocalTitle) => {
      const text = t.metadata?.title || t.name;
      return (
        (tokens.length > 0 && matchesLibraryQuery(text, tokens)) ||
        (altTokens.length > 0 && matchesLibraryQuery(text, altTokens))
      );
    };
    return [...localTitles].sort((a, b) => Number(matchesItem(b)) - Number(matchesItem(a)));
  }, [item, localTitles]);

  const suggestions = useMemo(
    () => (item ? titleSuggestions(item.title, item.altTitle) : []),
    [item?.title, item?.altTitle],
  );

  // Reset modal state whenever opened for a title
  useEffect(() => {
    if (!visible || !item) {
      abortRef.current?.abort();
      abortRef.current = null;
      return;
    }
    setView('sources');
    setSelectedProvider(undefined);
    setSearchQuery(item.title);
    setSubmittedQuery(item.title);
    setShowEmptyProviders(false);
  }, [visible, item?.key, item?.title]);

  // Auto-fetch from ALL installed providers in parallel (Nuvio-style)
  useEffect(() => {
    if (!visible || !item) return;
    const clean = submittedQuery.trim();
    if (!clean || orderedProviders.length === 0) {
      setProviderStates({});
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const initial: Record<string, ProviderFetchState> = {};
    for (const provider of orderedProviders) {
      initial[provider.value] = {status: 'loading', posts: []};
    }
    setProviderStates(initial);

    runProviderSearches({
      providers: orderedProviders,
      concurrency: 3,
      timeoutMs: 25_000,
      signal: controller.signal,
      search: (provider, providerSignal) =>
        providerManager.getSearchPosts({
          searchQuery: clean,
          page: 1,
          providerValue: provider.value,
          signal: providerSignal,
        }),
      onSettled: (provider, outcome) => {
        if (controller.signal.aborted) return;
        if ('error' in outcome) {
          setProviderStates(prev => ({
            ...prev,
            [provider.value]: {
              status: 'error',
              posts: [],
              error: outcome.error,
            },
          }));
          return;
        }
        setProviderStates(prev => ({
          ...prev,
          [provider.value]: {
            status: 'done',
            posts: outcome.posts,
          },
        }));
      },
    });

    return () => {
      controller.abort();
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
    };
  }, [visible, item?.key, submittedQuery, searchAttempt, orderedProviders]);

  const handleBackOrClose = () => {
    if (view !== 'sources') {
      setView('sources');
      return;
    }
    onClose();
  };

  const retryFailed = () => {
    const clean = submittedQuery.trim();
    if (!clean || !abortRef.current) return;
    const failedProviders = orderedProviders.filter(
      p => providerStates[p.value]?.status === 'error',
    );
    if (failedProviders.length === 0) return;

    setProviderStates(prev => {
      const next = {...prev};
      for (const p of failedProviders) {
        next[p.value] = {status: 'loading', posts: []};
      }
      return next;
    });

    const signal = abortRef.current.signal;
    runProviderSearches({
      providers: failedProviders,
      concurrency: 3,
      timeoutMs: 25_000,
      signal,
      search: (provider, providerSignal) =>
        providerManager.getSearchPosts({
          searchQuery: clean,
          page: 1,
          providerValue: provider.value,
          signal: providerSignal,
        }),
      onSettled: (provider, outcome) => {
        if (signal.aborted) return;
        if ('error' in outcome) {
          setProviderStates(prev => ({
            ...prev,
            [provider.value]: {status: 'error', posts: [], error: outcome.error},
          }));
          return;
        }
        setProviderStates(prev => ({
          ...prev,
          [provider.value]: {status: 'done', posts: outcome.posts},
        }));
      },
    });
  };

  if (!item) return null;

  const dialogWidth = Math.min(screenWidth - 28, isTV ? 620 : 440);
  const maxBodyHeight = screenHeight * 0.56;
  const linkedProviderName = currentAttachment
    ? currentAttachment.provider === 'local'
      ? 'Local content'
      : visibleProviders.find(p => p.value === currentAttachment.provider)?.display_name ||
        currentAttachment.provider
    : undefined;

  const matchedProviders = orderedProviders.filter(
    p => (providerStates[p.value]?.posts.length ?? 0) > 0,
  );
  const loadingProviders = orderedProviders.filter(
    p => providerStates[p.value]?.status === 'loading',
  );
  const emptyOrFailedProviders = orderedProviders.filter(p => {
    const st = providerStates[p.value];
    return st && st.status !== 'loading' && st.posts.length === 0;
  });
  const failedCount = orderedProviders.filter(
    p => providerStates[p.value]?.status === 'error',
  ).length;
  const settledCount = orderedProviders.length - loadingProviders.length;
  const totalMatches = matchedProviders.reduce(
    (sum, p) => sum + (providerStates[p.value]?.posts.length ?? 0),
    0,
  );
  const isFetching = loadingProviders.length > 0;

  const renderActionRow = ({
    keyProp,
    label,
    subtitle,
    leading,
    onPress,
    selected = false,
    preferredFocus = false,
  }: {
    keyProp: string;
    label: string;
    subtitle?: string;
    leading: React.ReactNode;
    onPress: () => void;
    selected?: boolean;
    preferredFocus?: boolean;
  }) => (
    <TVFocusable
      key={keyProp}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hasTVPreferredFocus={isTV && preferredFocus}
      registerScreenFocus={false}
      borderRadius={16}
      focusScale={1}
      focusBorderColor={focusBorderColor}
      style={{
        alignItems: 'center',
        backgroundColor: selected
          ? colors.secondaryContainer
          : colors.surfaceContainerHighest,
        borderRadius: 16,
        flexDirection: 'row',
        gap: 12,
        minHeight: 54,
        paddingHorizontal: 12,
      }}>
      {leading}
      <View style={{flex: 1}}>
        <AppText
          role="bodyLarge"
          numberOfLines={1}
          style={{color: selected ? colors.onSecondaryContainer : colors.onSurface}}>
          {label}
        </AppText>
        {subtitle ? (
          <AppText
            role="bodySmall"
            numberOfLines={1}
            style={{
              color: selected ? colors.onSecondaryContainer : colors.onSurfaceVariant,
            }}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {selected ? (
        <AppText role="labelSmallEmphasized" style={{color: colors.onSecondaryContainer}}>
          Linked
        </AppText>
      ) : null}
      <MaterialCommunityIcons
        name="chevron-right"
        size={20}
        color={selected ? colors.onSecondaryContainer : colors.onSurfaceVariant}
      />
    </TVFocusable>
  );

  const iconTile = (
    icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'],
    bg: string,
    fg: string,
  ) => (
    <View
      style={{
        alignItems: 'center',
        backgroundColor: bg,
        borderRadius: 10,
        height: 32,
        justifyContent: 'center',
        width: 32,
      }}>
      <MaterialCommunityIcons name={icon} size={18} color={fg} />
    </View>
  );

  const headerTitle =
    view === 'local-existing'
      ? 'Local titles'
      : currentAttachment
        ? 'Change linked source'
        : 'Sources';

  const frameStyle = {
    backgroundColor: colors.surfaceContainerHigh,
    borderColor: colors.outlineVariant,
    borderRadius: 28,
    borderWidth: isTV ? 1 : 0,
    maxHeight: screenHeight * 0.88,
    padding: isTV ? 26 : 20,
    width: dialogWidth,
  };

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={handleBackOrClose}>
      <View
        style={{
          alignItems: 'center',
          backgroundColor: 'rgba(0, 0, 0, 0.66)',
          flex: 1,
          justifyContent: 'center',
          paddingHorizontal: 14,
        }}>
        <Pressable
          focusable={false}
          accessible={false}
          importantForAccessibility="no"
          style={{position: 'absolute', top: 0, bottom: 0, left: 0, right: 0}}
          onPress={onClose}
        />
        <TVFocusGuide
          autoFocus
          trapFocusUp
          trapFocusDown
          trapFocusLeft
          trapFocusRight
          style={frameStyle}>
          <View style={{alignItems: 'center', flexDirection: 'row', gap: 10, marginBottom: 12}}>
            {view !== 'sources' ? (
              <TVFocusable
                accessibilityRole="button"
                accessibilityLabel="Back to sources"
                onPress={handleBackOrClose}
                registerScreenFocus={false}
                borderRadius={16}
                focusBorderColor={focusBorderColor}
                style={{
                  alignItems: 'center',
                  backgroundColor: colors.surfaceContainerHighest,
                  borderRadius: 16,
                  height: 36,
                  justifyContent: 'center',
                  width: 36,
                }}>
                <MaterialCommunityIcons name="arrow-left" size={20} color={colors.onSurface} />
              </TVFocusable>
            ) : null}

            {view === 'search' && selectedProvider ? (
              <View style={{alignItems: 'center', flex: 1, flexDirection: 'row', gap: 10}}>
                <ProviderIcon
                  uri={selectedProvider.icon}
                  name={selectedProvider.display_name}
                  size={26}
                  background={colors.secondaryContainer}
                  color={colors.onSecondaryContainer}
                />
                <AppText
                  role="titleLargeEmphasized"
                  numberOfLines={1}
                  style={{color: colors.onSurface, flex: 1}}>
                  {selectedProvider.display_name}
                </AppText>
              </View>
            ) : (
              <AppText
                role="titleLargeEmphasized"
                numberOfLines={1}
                style={{color: colors.onSurface, flex: 1}}>
                {headerTitle}
              </AppText>
            )}

            {item.url && view === 'sources' ? (
              <TVFocusable
                accessibilityRole="button"
                accessibilityLabel={`Open on ${externalServiceLabel(item.service)}`}
                onPress={() => {
                  Linking.openURL(item.url!).catch(() => {});
                }}
                registerScreenFocus={false}
                borderRadius={18}
                focusBorderColor={focusBorderColor}
                style={{alignItems: 'center', height: 36, justifyContent: 'center', width: 36}}>
                <MaterialCommunityIcons name="web" size={21} color={colors.onSurfaceVariant} />
              </TVFocusable>
            ) : null}

            <TVFocusable
              ref={setCloseNodeRef}
              onLayout={() => {
                if (!isTV) return;
                const h = closeRef.current ? findNodeHandle(closeRef.current) : null;
                setCloseHandle(prev => (prev === h ? prev : h));
              }}
              nextFocusUp={closeHandle ?? undefined}
              nextFocusRight={closeHandle ?? undefined}
              accessibilityRole="button"
              accessibilityLabel="Close"
              onPress={onClose}
              registerScreenFocus={false}
              borderRadius={18}
              focusBorderColor={focusBorderColor}
              style={{alignItems: 'center', height: 36, justifyContent: 'center', width: 36}}>
              <MaterialCommunityIcons name="close" size={22} color={colors.onSurfaceVariant} />
            </TVFocusable>
          </View>

          {view === 'sources' ? (
            <>
              {/* Title Card */}
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: colors.surfaceContainer,
                  borderRadius: 18,
                  flexDirection: 'row',
                  gap: 12,
                  marginBottom: 10,
                  padding: 10,
                }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: colors.surfaceContainerHighest,
                    borderRadius: 10,
                    height: 60,
                    justifyContent: 'center',
                    overflow: 'hidden',
                    width: 40,
                  }}>
                  {item.poster ? (
                    <Image
                      source={{uri: item.poster}}
                      resizeMode="cover"
                      style={{height: '100%', width: '100%'}}
                    />
                  ) : (
                    <MaterialCommunityIcons
                      name="movie-open-outline"
                      size={20}
                      color={colors.primary}
                    />
                  )}
                </View>
                <View style={{flex: 1, gap: 2}}>
                  <AppText
                    role="titleSmallEmphasized"
                    numberOfLines={2}
                    style={{color: colors.onSurface}}>
                    {item.title}
                  </AppText>
                  <AppText
                    role="bodySmall"
                    numberOfLines={1}
                    style={{color: colors.onSurfaceVariant}}>
                    {buildSummaryLine(item)}
                  </AppText>
                  {linkedProviderName ? (
                    <AppText
                      role="labelSmallEmphasized"
                      numberOfLines={1}
                      style={{color: colors.primary, marginTop: 2}}>
                      Linked: {linkedProviderName}
                    </AppText>
                  ) : null}
                </View>
              </View>

              {/* Search Bar across all providers */}
              <View style={{flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 8}}>
                <TVTextField
                  accessibilityLabel="Search all providers"
                  focusBorderColor={focusBorderColor}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                  onSubmitEditing={() => setSubmittedQuery(searchQuery.trim())}
                  placeholder="Search all providers…"
                  placeholderTextColor={colors.onSurfaceVariant}
                  returnKeyType="search"
                  style={{
                    backgroundColor: colors.surfaceContainerHighest,
                    borderColor: colors.outlineVariant,
                    borderRadius: 14,
                    borderWidth: 1,
                    color: colors.onSurface,
                    flex: 1,
                    fontSize: 14,
                    height: 42,
                    paddingHorizontal: 12,
                  }}
                />
                <TVFocusable
                  accessibilityRole="button"
                  accessibilityLabel="Search all providers"
                  onPress={() => {
                    const next = searchQuery.trim();
                    if (next === submittedQuery) {
                      setSearchAttempt(value => value + 1);
                    } else {
                      setSubmittedQuery(next);
                    }
                  }}
                  registerScreenFocus={false}
                  borderRadius={14}
                  focusScale={1}
                  focusBorderColor={focusBorderColor}
                  style={{
                    alignItems: 'center',
                    backgroundColor: colors.primaryContainer,
                    borderRadius: 14,
                    height: 42,
                    justifyContent: 'center',
                    width: 42,
                  }}>
                  <MaterialCommunityIcons
                    name="magnify"
                    size={20}
                    color={colors.onPrimaryContainer}
                  />
                </TVFocusable>
              </View>

              {/* Quick title suggestion chips */}
              {suggestions.length > 0 ? (
                <View
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    gap: 6,
                    marginBottom: 8,
                  }}>
                  {suggestions.map(suggestion => (
                    <TVFocusable
                      key={suggestion}
                      accessibilityRole="button"
                      accessibilityLabel={`Try ${suggestion}`}
                      onPress={() => {
                        setSearchQuery(suggestion);
                        setSubmittedQuery(suggestion);
                      }}
                      registerScreenFocus={false}
                      borderRadius={12}
                      focusScale={1}
                      focusBorderColor={focusBorderColor}
                      style={{
                        backgroundColor: colors.surfaceContainer,
                        borderColor: colors.outlineVariant,
                        borderRadius: 12,
                        borderWidth: 1,
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                      }}>
                      <AppText role="labelSmall" numberOfLines={1} style={{color: colors.primary}}>
                        Try: {suggestion}
                      </AppText>
                    </TVFocusable>
                  ))}
                </View>
              ) : null}

              {/* Live status bar */}
              {orderedProviders.length > 0 ? (
                <View
                  style={{
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    marginBottom: 8,
                    paddingHorizontal: 4,
                  }}>
                  <View style={{alignItems: 'center', flexDirection: 'row', gap: 8, flex: 1}}>
                    {isFetching ? <LoadingIndicator size={16} /> : null}
                    <AppText
                      role="labelMedium"
                      numberOfLines={1}
                      style={{color: colors.onSurfaceVariant, flex: 1}}>
                      {isFetching
                        ? `Fetching sources (${settledCount}/${orderedProviders.length}) · ${totalMatches} found`
                        : totalMatches > 0
                          ? `Found ${totalMatches} ${totalMatches === 1 ? 'match' : 'matches'} across ${matchedProviders.length} ${matchedProviders.length === 1 ? 'provider' : 'providers'}`
                          : 'No matches found across providers'}
                    </AppText>
                  </View>
                  {!isFetching && failedCount > 0 ? (
                    <TVFocusable
                      accessibilityRole="button"
                      accessibilityLabel="Retry failed providers"
                      onPress={retryFailed}
                      registerScreenFocus={false}
                      borderRadius={10}
                      focusScale={1}
                      focusBorderColor={focusBorderColor}
                      style={{
                        backgroundColor: colors.surfaceContainerHighest,
                        borderRadius: 10,
                        paddingHorizontal: 10,
                        paddingVertical: 4,
                      }}>
                      <AppText role="labelSmallEmphasized" style={{color: colors.primary}}>
                        Retry ({failedCount})
                      </AppText>
                    </TVFocusable>
                  ) : null}
                </View>
              ) : null}

              {/* Scrollable live results */}
              <ScrollView
                focusable={false}
                accessible={false}
                style={{flexGrow: 0, maxHeight: maxBodyHeight}}
                contentContainerStyle={{gap: 10, paddingBottom: 4}}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}>
                {orderedProviders.length === 0 ? (
                  <View
                    style={{
                      backgroundColor: colors.surfaceContainer,
                      borderRadius: 16,
                      padding: 14,
                    }}>
                    <AppText role="bodySmall" style={{color: colors.onSurfaceVariant}}>
                      No providers installed
                    </AppText>
                  </View>
                ) : (
                  <>
                    {/* Matched providers & direct clickable results */}
                    {matchedProviders.map(provider => {
                      const posts = providerStates[provider.value]?.posts ?? [];
                      const visiblePosts = posts.slice(0, MAX_INLINE_POSTS_PER_PROVIDER);
                      const hasMore = posts.length > MAX_INLINE_POSTS_PER_PROVIDER;
                      const isLinked = currentAttachment?.provider === provider.value;

                      return (
                        <View
                          key={provider.value}
                          style={{
                            backgroundColor: colors.surfaceContainer,
                            borderRadius: 18,
                            gap: 8,
                            padding: 10,
                          }}>
                          {/* Provider Header */}
                          <View
                            style={{
                              alignItems: 'center',
                              flexDirection: 'row',
                              justifyContent: 'space-between',
                              gap: 8,
                            }}>
                            <View
                              style={{
                                alignItems: 'center',
                                flex: 1,
                                flexDirection: 'row',
                                gap: 8,
                              }}>
                              <ProviderIcon
                                uri={provider.icon}
                                name={provider.display_name}
                                size={22}
                                background={colors.secondaryContainer}
                                color={colors.onSecondaryContainer}
                              />
                              <AppText
                                role="labelLargeEmphasized"
                                numberOfLines={1}
                                style={{color: colors.onSurface, flex: 1}}>
                                {provider.display_name}
                              </AppText>
                              {isLinked ? (
                                <AppText
                                  role="labelSmallEmphasized"
                                  style={{color: colors.primary}}>
                                  Linked
                                </AppText>
                              ) : null}
                            </View>
                            <TVFocusable
                              accessibilityRole="button"
                              accessibilityLabel={`Open ${provider.display_name} search`}
                              onPress={() => {
                                setSelectedProvider(provider);
                                setView('search');
                              }}
                              registerScreenFocus={false}
                              borderRadius={10}
                              focusScale={1}
                              focusBorderColor={focusBorderColor}
                              style={{
                                alignItems: 'center',
                                flexDirection: 'row',
                                gap: 2,
                                paddingHorizontal: 6,
                                paddingVertical: 3,
                              }}>
                              <AppText role="labelSmall" style={{color: colors.primary}}>
                                {hasMore ? `All ${posts.length}` : 'Refine'}
                              </AppText>
                              <MaterialCommunityIcons
                                name="chevron-right"
                                size={15}
                                color={colors.primary}
                              />
                            </TVFocusable>
                          </View>

                          {/* Direct clickable posts */}
                          {visiblePosts.map((post, idx) => (
                            <TVFocusable
                              key={`${provider.value}:${post.link}:${idx}`}
                              accessibilityRole="button"
                              accessibilityLabel={`Open ${post.title} from ${provider.display_name}`}
                              onPress={() =>
                                onAttach({
                                  provider: provider.value,
                                  link: post.link,
                                  title: post.title,
                                  poster: post.image || item.poster,
                                })
                              }
                              registerScreenFocus={false}
                              borderRadius={14}
                              focusScale={1}
                              focusBorderColor={focusBorderColor}
                              style={{
                                alignItems: 'center',
                                backgroundColor: colors.surfaceContainerHighest,
                                borderRadius: 14,
                                flexDirection: 'row',
                                gap: 10,
                                padding: 8,
                              }}>
                              <View
                                style={{
                                  alignItems: 'center',
                                  backgroundColor: colors.surfaceContainer,
                                  borderRadius: 8,
                                  height: 52,
                                  justifyContent: 'center',
                                  overflow: 'hidden',
                                  width: 36,
                                }}>
                                {post.image ? (
                                  <Image
                                    source={{uri: post.image}}
                                    resizeMode="cover"
                                    style={{height: '100%', width: '100%'}}
                                  />
                                ) : (
                                  <MaterialCommunityIcons
                                    name="movie-open-outline"
                                    size={18}
                                    color={colors.onSurfaceVariant}
                                  />
                                )}
                              </View>
                              <View style={{flex: 1, gap: 2}}>
                                <AppText
                                  role="bodyMedium"
                                  numberOfLines={2}
                                  style={{color: colors.onSurface}}>
                                  {post.title}
                                </AppText>
                                {post.tag ? (
                                  <AppText
                                    role="labelSmall"
                                    numberOfLines={1}
                                    style={{color: colors.onSurfaceVariant}}>
                                    {post.tag}
                                  </AppText>
                                ) : null}
                              </View>
                              <MaterialCommunityIcons
                                name="play-circle-outline"
                                size={22}
                                color={colors.primary}
                              />
                            </TVFocusable>
                          ))}
                        </View>
                      );
                    })}

                    {/* Providers currently still searching */}
                    {loadingProviders.length > 0 ? (
                      <View style={{gap: 6}}>
                        <AppText
                          role="labelMediumEmphasized"
                          style={{color: colors.onSurfaceVariant, paddingHorizontal: 4}}>
                          Searching…
                        </AppText>
                        <View style={{flexDirection: 'row', flexWrap: 'wrap', gap: 6}}>
                          {loadingProviders.map(provider => (
                            <View
                              key={provider.value}
                              style={{
                                alignItems: 'center',
                                backgroundColor: colors.surfaceContainer,
                                borderRadius: 12,
                                flexDirection: 'row',
                                gap: 6,
                                paddingHorizontal: 10,
                                paddingVertical: 6,
                              }}>
                              <ProviderIcon
                                uri={provider.icon}
                                name={provider.display_name}
                                size={18}
                                background={colors.secondaryContainer}
                                color={colors.onSecondaryContainer}
                              />
                              <AppText
                                role="labelSmall"
                                numberOfLines={1}
                                style={{color: colors.onSurfaceVariant}}>
                                {provider.display_name}
                              </AppText>
                            </View>
                          ))}
                        </View>
                      </View>
                    ) : null}

                    {/* Collapsible no-match / failed providers for manual search */}
                    {emptyOrFailedProviders.length > 0 ? (
                      <View style={{gap: 8}}>
                        <TVFocusable
                          accessibilityRole="button"
                          accessibilityLabel="Toggle providers with no matches"
                          onPress={() => setShowEmptyProviders(v => !v)}
                          registerScreenFocus={false}
                          borderRadius={14}
                          focusScale={1}
                          focusBorderColor={focusBorderColor}
                          style={{
                            alignItems: 'center',
                            backgroundColor: colors.surfaceContainer,
                            borderRadius: 14,
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            paddingHorizontal: 12,
                            paddingVertical: 10,
                          }}>
                          <AppText role="labelMedium" style={{color: colors.onSurfaceVariant}}>
                            {showEmptyProviders ? 'Hide' : 'Show'} {emptyOrFailedProviders.length}{' '}
                            other {emptyOrFailedProviders.length === 1 ? 'provider' : 'providers'}
                          </AppText>
                          <MaterialCommunityIcons
                            name={showEmptyProviders ? 'chevron-up' : 'chevron-down'}
                            size={18}
                            color={colors.onSurfaceVariant}
                          />
                        </TVFocusable>

                        {showEmptyProviders
                          ? emptyOrFailedProviders.map(provider => {
                              const st = providerStates[provider.value];
                              return renderActionRow({
                                keyProp: provider.value,
                                label: provider.display_name,
                                subtitle:
                                  st?.status === 'error'
                                    ? st.error || 'Failed · Tap to search manually'
                                    : 'No match · Tap to search manually',
                                selected: currentAttachment?.provider === provider.value,
                                leading: (
                                  <ProviderIcon
                                    uri={provider.icon}
                                    name={provider.display_name}
                                    size={32}
                                    background={colors.secondaryContainer}
                                    color={colors.onSecondaryContainer}
                                  />
                                ),
                                onPress: () => {
                                  setSelectedProvider(provider);
                                  setView('search');
                                },
                              });
                            })
                          : null}
                      </View>
                    ) : null}
                  </>
                )}

                {/* Local Content section (kept accessible below providers) */}
                <AppText
                  role="labelMediumEmphasized"
                  style={{
                    color: colors.onSurfaceVariant,
                    marginTop: 6,
                    paddingHorizontal: 4,
                  }}>
                  Local
                </AppText>
                {renderActionRow({
                  keyProp: 'local-import',
                  label: 'Import local content',
                  subtitle: 'Pick a video folder on this device',
                  leading: iconTile(
                    'folder-play-outline',
                    colors.primaryContainer,
                    colors.onPrimaryContainer,
                  ),
                  onPress: () => onImportLocalFolder(item),
                })}
                {sortedLocalTitles.length > 0
                  ? renderActionRow({
                      keyProp: 'local-existing',
                      label: 'Choose existing local title',
                      subtitle: `${sortedLocalTitles.length} local ${sortedLocalTitles.length === 1 ? 'title' : 'titles'}`,
                      leading: iconTile(
                        'folder-outline',
                        colors.secondaryContainer,
                        colors.onSecondaryContainer,
                      ),
                      onPress: () => setView('local-existing'),
                    })
                  : null}
              </ScrollView>
            </>
          ) : view === 'local-existing' ? (
            <ExternalTitleLocalPicker
              item={item}
              titles={sortedLocalTitles}
              maxBodyHeight={maxBodyHeight + 40}
              onSelect={onAttach}
            />
          ) : selectedProvider ? (
            <ExternalTitleProviderSearch
              item={item}
              provider={selectedProvider}
              maxBodyHeight={maxBodyHeight}
              onSelectPost={onAttach}
            />
          ) : null}
        </TVFocusGuide>
      </View>
    </Modal>
  );
};

export default ExternalTitleAttachModal;
