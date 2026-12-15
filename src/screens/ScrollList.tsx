```react
import ScreenSafeArea from '../components/ui/ScreenSafeArea';
import { View, Pressable, useWindowDimensions } from 'react-native';
import React, { useEffect, useState, useRef, useMemo, useCallback, memo } from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { HomeStackParamList, SearchStackParamList } from '../App';
import { Post } from '../lib/providers/types';
import { Image } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {useBrowsingProvider} from '../lib/hooks/useVisibleProviders';
import { settingsStorage } from '../lib/storage';
import { FlashList } from '@shopify/flash-list';
import { BlurView } from 'expo-blur';
import Svg, { Circle, Path, Polygon, Rect } from 'react-native-svg';
import SkeletonLoader from '../components/Skeleton';
import { providerManager } from '../lib/services/ProviderManager';
import IconButton from '../components/ui/IconButton';
import AppText from '../components/ui/Text';
import { useM3Colors } from '../theme/M3PaletteContext';
import { parseAspectRatio } from '../components/MediaPosterCard';
import { isTV, useTVRemote } from '../lib/tv';
import { useTVFocusBorderColor } from '../lib/tv/useTVFocusBorderColor';
import {
  useSafeIsNavFocused,
  useTVNavFocusMemory,
} from '../lib/tv/useTVNavFocusMemory';
import { useFloatingTabBarInset } from '../components/navigation/FloatingTabBarInsetContext';

type Props = NativeStackScreenProps<HomeStackParamList, 'ScrollList'>;

type ListItem = Post | { id: string; isSkeleton: true };

const GRID_POSTER_WIDTH = 100;
const GRID_POSTER_HEIGHT = 150;
const LIST_POSTER_WIDTH = 70;
const LIST_POSTER_HEIGHT = 100;
// Screen container uses p-4 and each grid cell uses m-3 on both sides.
const GRID_SCREEN_PADDING = 16;
const GRID_ITEM_MARGIN = 12;
const GRID_POSTER_ASPECT_RATIO = GRID_POSTER_HEIGHT / GRID_POSTER_WIDTH;

type SourceBrandId =
  | 'netflix'
  | 'hotstar'
  | 'disney'
  | 'prime'
  | 'castle'
  | 'moviebox'
  | 'sonyliv'
  | 'zee5'
  | 'jiocinema'
  | 'appletv'
  | 'max'
  | 'crunchyroll'
  | 'hulu'
  | 'paramount'
  | 'youtube'
  | 'mxplayer'
  | 'generic';

interface SourceBrandStyle {
  id: SourceBrandId;
  bg: string;
  border: string;
  accent: string;
  text: string;
  shortLabel?: string;
}

const FALLBACK_COLORS = [
  { bg: '#1E293B', border: '#38BDF8', accent: '#38BDF8', text: '#E0F2FE' },
  { bg: '#2E1065', border: '#A855F7', accent: '#C084FC', text: '#F3E8FF' },
  { bg: '#064E3B', border: '#10B981', accent: '#34D399', text: '#D1FAE5' },
  { bg: '#451A03', border: '#F59E0B', accent: '#FBBF24', text: '#FEF3C7' },
  { bg: '#4C0519', border: '#FB7185', accent: '#FDA4AF', text: '#FFE4E6' },
];

function parseSourceTag(rawTag: string): { isLive: boolean; sourceName: string } {
  const trimmed = rawTag.trim();
  if (!trimmed) return { isLive: false, sourceName: '' };
  if (/^LIVE$/i.test(trimmed)) return { isLive: true, sourceName: '' };
  const liveMatch = trimmed.match(/^LIVE\s*[·•|-]\s*(.+)$/i);
  if (liveMatch) {
    return { isLive: true, sourceName: liveMatch[1].trim() };
  }
  return { isLive: false, sourceName: trimmed };
}

function getSourceBrand(sourceName: string): SourceBrandStyle {
  const norm = sourceName.toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (norm.includes('netflix') || norm === 'nf') {
    return { id: 'netflix', bg: '#141414', border: '#E50914', accent: '#E50914', text: '#FFFFFF' };
  }
  if (norm.includes('hotstar') || norm.includes('jiohotstar')) {
    return { id: 'hotstar', bg: '#0A1D56', border: '#2563EB', accent: '#38BDF8', text: '#FFFFFF' };
  }
  if (norm.includes('disney')) {
    return { id: 'disney', bg: '#0B1E5B', border: '#1D4ED8', accent: '#60A5FA', text: '#FFFFFF' };
  }
  if (norm.includes('prime') || norm.includes('amazon')) {
    return { id: 'prime', bg: '#0F171E', border: '#00A8E1', accent: '#00A8E1', text: '#FFFFFF' };
  }
  if (norm.includes('castle')) {
    return { id: 'castle', bg: '#2E1065', border: '#8B5CF6', accent: '#C4B5FD', text: '#FFFFFF' };
  }
  if (norm.includes('moviebox')) {
    const isIndia = /\bin\b|india/i.test(sourceName);
    return {
      id: 'moviebox',
      bg: '#1F1218',
      border: isIndia ? '#F59E0B' : '#E11D48',
      accent: isIndia ? '#FBBF24' : '#FB7185',
      text: '#FFFFFF',
      shortLabel: isIndia ? 'IN' : undefined,
    };
  }
  if (norm.includes('sonyliv') || norm.includes('sony')) {
    return { id: 'sonyliv', bg: '#111827', border: '#F59E0B', accent: '#FBBF24', text: '#FFFFFF' };
  }
  if (norm.includes('zee5') || norm.includes('zee')) {
    return { id: 'zee5', bg: '#2D0A4E', border: '#A855F7', accent: '#D8B4FE', text: '#FFFFFF' };
  }
  if (norm.includes('jiocinema') || norm.includes('jio')) {
    return { id: 'jiocinema', bg: '#3B0726', border: '#EC4899', accent: '#F472B6', text: '#FFFFFF' };
  }
  if (norm.includes('apple')) {
    return { id: 'appletv', bg: '#1C1C1E', border: '#8E8E93', accent: '#FFFFFF', text: '#FFFFFF' };
  }
  if (norm.includes('hbo') || norm === 'max' || norm.includes('hbomax')) {
    return { id: 'max', bg: '#07144D', border: '#3B82F6', accent: '#93C5FD', text: '#FFFFFF' };
  }
  if (norm.includes('crunchyroll')) {
    return { id: 'crunchyroll', bg: '#2C1204', border: '#F47521', accent: '#F47521', text: '#FFFFFF' };
  }
  if (norm.includes('hulu')) {
    return { id: 'hulu', bg: '#06281A', border: '#1CE783', accent: '#1CE783', text: '#FFFFFF' };
  }
  if (norm.includes('paramount')) {
    return { id: 'paramount', bg: '#062052', border: '#0064FF', accent: '#60A5FA', text: '#FFFFFF' };
  }
  if (norm.includes('youtube') || norm === 'yt') {
    return { id: 'youtube', bg: '#2B0909', border: '#FF0000', accent: '#FF0000', text: '#FFFFFF' };
  }
  if (norm.includes('mxplayer') || norm === 'mx') {
    return { id: 'mxplayer', bg: '#082040', border: '#0078FF', accent: '#38BDF8', text: '#FFFFFF' };
  }

  let hash = 0;
  for (let i = 0; i < norm.length; i++) {
    hash = (hash * 31 + norm.charCodeAt(i)) % FALLBACK_COLORS.length;
  }
  const palette = FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length];
  return { id: 'generic', ...palette };
}

function getSourceInitials(sourceName: string): string {
  const words = sourceName
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return sourceName.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || 'TV';
}

const ProviderSourceLogo = memo(({ sourceName }: { sourceName: string }) => {
  const brand = getSourceBrand(sourceName);

  const renderGlyph = () => {
    switch (brand.id) {
      case 'netflix':
        return (
          <Svg width={24} height={24} viewBox="0 0 24 24">
            <Path d="M6 3h3.2v18H6V3z" fill="#B20710" />
            <Path d="M14.8 3H18v18h-3.2V3z" fill="#B20710" />
            <Path d="M6 3h3.3l8.7 18h-3.3L6 3z" fill="#E50914" />
          </Svg>
        );
      case 'hotstar':
      case 'disney':
        return (
          <Svg width={24} height={24} viewBox="0 0 24 24">
            <Polygon
              points="12,2.5 14.3,9.2 21.5,9.2 15.7,13.4 17.9,20.2 12,16.1 6.1,20.2 8.3,13.4 2.5,9.2 9.7,9.2"
              fill={brand.accent}
            />
          </Svg>
        );
      case 'prime':
        return (
          <Svg width={26} height={24} viewBox="0 0 26 24">
            <Path
              d="M3 13.5c3.2 3.2 8.2 4.5 14.2 3.2 1.8-.4 3.4-1.1 4.6-2"
              stroke="#00A8E1"
              strokeWidth={2.4}
              strokeLinecap="round"
              fill="none"
            />
            <Path
              d="M19.5 13.2l3.3.6-.8 3.2"
              stroke="#00A8E1"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <Polygon points="10,5.5 10,11.5 15.5,8.5" fill="#FFFFFF" />
          </Svg>
        );
      case 'castle':
        return (
          <Svg width={24} height={24} viewBox="0 0 24 24">
            <Path
              d="M4 19V8h2.5v2.5H9V6h2.2v2.5h1.6V6H15v4.5h2.5V8H20v11H4zm6.5 0v-4.2c0-.8.7-1.5 1.5-1.5s1.5.7 1.5 1.5V19h-3z"
              fill={brand.accent}
            />
          </Svg>
        );
      case 'moviebox':
        return (
          <Svg width={24} height={24} viewBox="0 0 24 24">
            <Rect
              x={3}
              y={5}
              width={18}
              height={14}
              rx={3}
              stroke={brand.accent}
              strokeWidth={2}
              fill="none"
            />
            <Polygon points="10,9 10,15 15.5,12" fill={brand.accent} />
          </Svg>
        );
      case 'youtube':
        return (
          <Svg width={24} height={24} viewBox="0 0 24 24">
            <Rect x={2} y={5.5} width={20} height={13} rx={3.5} fill="#FF0000" />
            <Polygon points="10,9 10,15 15.5,12" fill="#FFFFFF" />
          </Svg>
        );
      case 'crunchyroll':
        return (
          <Svg width={24} height={24} viewBox="0 0 24 24">
            <Circle cx={12} cy={12} r={8.5} fill="#F47521" />
            <Circle cx={13.5} cy={12} r={5.2} fill="#2C1204" />
            <Circle cx={15.2} cy={10.5} r={2.2} fill="#F47521" />
          </Svg>
        );
      case 'mxplayer':
      case 'jiocinema':
        return (
          <Svg width={24} height={24} viewBox="0 0 24 24">
            <Circle cx={12} cy={12} r={8.5} stroke={brand.accent} strokeWidth={2} fill="none" />
            <Polygon points="10,8.5 10,15.5 16,12" fill={brand.accent} />
          </Svg>
        );
      default: {
        const badgeText =
          brand.id === 'sonyliv'
            ? 'LIV'
            : brand.id === 'zee5'
              ? 'Z5'
              : brand.id === 'max'
                ? 'MAX'
                : brand.id === 'hulu'
                  ? 'hulu'
                  : brand.id === 'appletv'
                    ? 'tv+'
                    : brand.id === 'paramount'
                      ? 'P+'
                      : getSourceInitials(sourceName);
        return (
          <AppText
            role="labelSmallEmphasized"
            numberOfLines={1}
            style={{
              color: brand.accent,
              fontWeight: '900',
              fontSize: badgeText.length > 3 ? 10 : 12,
              letterSpacing: 0.4,
            }}>
            {badgeText}
          </AppText>
        );
      }
    }
  };

  return (
    <View
      style={{
        width: 44,
        height: 44,
        borderRadius: 12,
        backgroundColor: brand.bg,
        borderWidth: 1.5,
        borderColor: brand.border,
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
      }}>
      {renderGlyph()}
      {brand.shortLabel ? (
        <View
          style={{
            position: 'absolute',
            bottom: -4,
            right: -4,
            backgroundColor: brand.border,
            borderRadius: 4,
            paddingHorizontal: 3,
            paddingVertical: 1,
          }}>
          <AppText
            role="labelSmallEmphasized"
            style={{ color: '#111111', fontSize: 8, fontWeight: '900' }}>
            {brand.shortLabel}
          </AppText>
        </View>
      ) : null}
    </View>
  );
});

const ScrollListCard = memo(({
  item,
  viewType,
  gridPosterWidth,
  dominantRatio,
  hasTVPreferredFocus,
  onPress,
  onTVFocus,
}: {
  item: Post;
  viewType: number;
  gridPosterWidth: number;
  dominantRatio: number;
  hasTVPreferredFocus: boolean;
  onPress: () => void;
  onTVFocus?: () => void;
}) => {
  const colors = useM3Colors();
  const focusBorderColor = useTVFocusBorderColor();
  const [isFocused, setIsFocused] = useState(false);
  const pressableRef = useRef<View>(null);
  const isNavFocused = useSafeIsNavFocused();
  const {
    preferredFocus,
    onFocus: rememberFocus,
    onBlur: forgetFocus,
  } = useTVNavFocusMemory({
    ref: pressableRef,
    isNavFocused,
    hasTVPreferredFocus,
  });

  const lastPressTime = useRef<number>(0);
  const handlePress = useCallback(() => {
    const now = Date.now();
    if (now - lastPressTime.current < 300) return;
    lastPressTime.current = now;
    onPress();
  }, [onPress]);

  useTVRemote(
    evt => {
      if (
        isFocused &&
        (evt.eventType === 'select' || evt.eventType === 'playPause') &&
        (evt.eventKeyAction === undefined || evt.eventKeyAction === 1)
      ) {
        handlePress();
      }
    },
    isTV && isFocused,
  );

  const itemRatio = parseAspectRatio(item.aspectRatio, dominantRatio);
  const cardHeight = Math.round(gridPosterWidth / itemRatio);
  const activeBorderRadius =
    typeof item.borderRadius === 'number' && item.borderRadius >= 0
      ? item.borderRadius
      : 10;
  const rawTag =
    item.cornerTag ??
    item.tag ??
    (item as any).badge ??
    (item as any).rating;
  const activeTag = rawTag != null ? String(rawTag).trim() : '';
  const { isLive, sourceName } = parseSourceTag(activeTag);
  const sourceBrand = sourceName.length > 0 ? getSourceBrand(sourceName) : null;

  const listWidth = itemRatio > 1.2 ? 110 : LIST_POSTER_WIDTH;
  const listHeight = Math.round(listWidth / itemRatio);
  const showPosterBadge = viewType === 1 ? activeTag.length > 0 : isLive;
  const posterBadgeText = viewType === 1 ? activeTag.toUpperCase() : 'LIVE';

  return (
    <Pressable
      ref={pressableRef}
      focusable={true}
      isTVSelectable={true}
      hasTVPreferredFocus={preferredFocus}
      onFocus={() => {
        setIsFocused(true);
        rememberFocus();
        onTVFocus?.();
      }}
      onBlur={() => {
        setIsFocused(false);
        forgetFocus();
      }}
      onPress={handlePress}
      style={{
        zIndex: isFocused ? 999 : 1,
        transform: [{scale: isFocused ? 1.05 : 1}],
      }}
      className={
        viewType === 1
          ? 'flex flex-col m-3 items-center'
          : 'flex-row m-3 items-center'
      }>
      <View
        style={{
          position: 'relative',
          width: viewType === 1 ? gridPosterWidth : listWidth,
          height: viewType === 1 ? cardHeight : listHeight,
          borderRadius: activeBorderRadius,
          overflow: 'hidden',
          backgroundColor: colors.surfaceContainerHigh,
          // Fixed width so focus does not shrink the poster.
          borderWidth: isTV ? 3 : 1,
          borderColor: isFocused ? focusBorderColor : colors.outlineVariant,
        }}>
        <Image
          source={{
            uri:
              item.image ||
              'https://placehold.jp/24/363636/ffffff/100x150.png?text=Vega',
          }}
          resizeMode="cover"
          resizeMethod="resize"
          style={{
            width: '100%',
            height: '100%',
          }}
        />
        {showPosterBadge ? (
          <View
            style={{
              position: 'absolute',
              top: 5,
              right: 5,
              maxWidth: '90%',
              borderRadius: 5,
              overflow: 'hidden',
              zIndex: 10,
              elevation: 6,
              backgroundColor: isLive && viewType !== 1 ? '#DC2626' : 'rgba(0, 0, 0, 0.65)',
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.35,
              shadowRadius: 4,
            }}>
            <BlurView
              intensity={45}
              tint="systemMaterialDark"
              style={{
                backgroundColor:
                  isLive && viewType !== 1
                    ? 'rgba(220, 38, 38, 0.85)'
                    : 'rgba(0, 0, 0, 0.20)',
                paddingHorizontal: 6,
                paddingVertical: 2,
              }}>
              <AppText
                role="labelSmallEmphasized"
                numberOfLines={1}
                ellipsizeMode="tail"
                style={{
                  color: '#FFFFFF',
                  fontWeight: '800',
                  fontSize: 9.5,
                  letterSpacing: 0.5,
                  textShadowColor: 'rgba(0, 0, 0, 0.85)',
                  textShadowOffset: { width: 0, height: 1 },
                  textShadowRadius: 3,
                }}>
                {posterBadgeText}
              </AppText>
            </BlurView>
          </View>
        ) : null}
      </View>
      {viewType === 1 ? (
        <AppText
          role="bodySmall"
          numberOfLines={2}
          style={{ width: gridPosterWidth, marginTop: 6 }}
          className={`text-center text-m3-on-surface ${isFocused ? 'font-bold' : ''}`}>
          {item.title}
        </AppText>
      ) : (
        <View
          className="ml-3.5 flex-1 flex-row items-center justify-between"
          style={{ gap: 12 }}>
          <View className="flex-1 justify-center">
            <AppText
              role="bodyLargeEmphasized"
              numberOfLines={2}
              className={`text-m3-on-surface ${isFocused ? 'font-bold' : ''}`}>
              {item.title}
            </AppText>
            {sourceName.length > 0 && sourceBrand ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  marginTop: 6,
                }}>
                <View
                  style={{
                    backgroundColor: sourceBrand.bg,
                    borderColor: sourceBrand.border,
                    borderWidth: 1,
                    borderRadius: 6,
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                  }}>
                  <AppText
                    role="labelSmallEmphasized"
                    numberOfLines={1}
                    style={{
                      color: sourceBrand.text,
                      fontSize: 10.5,
                      fontWeight: '700',
                      letterSpacing: 0.4,
                    }}>
                    {sourceName.toUpperCase()}
                  </AppText>
                </View>
              </View>
            ) : null}
          </View>
          {sourceName.length > 0 ? (
            <ProviderSourceLogo sourceName={sourceName} />
          ) : null}
        </View>
      )}
    </Pressable>
  );
});

const ScrollList = ({ route }: Props): React.ReactElement => {
  const colors = useM3Colors();
  const floatingTabBarInset = useFloatingTabBarInset();
  const { width: windowWidth } = useWindowDimensions();
  const navigation =
    useNavigation<NativeStackNavigationProp<SearchStackParamList>>();
  const [posts, setPosts] = useState<Post[]>([]);
  const { filter, providerValue } = route.params;
  const [page, setPage] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isEnd, setIsEnd] = useState<boolean>(false);
  const provider = useBrowsingProvider();
  const [viewType, setViewType] = useState<number>(
    settingsStorage.getListViewType(),
  );
  // FlashList recycles cells, so "index === 0" turns true again whenever a
  // cell is reused for the first item. Only claim focus until a card has it.
  const [initialCardFocused, setInitialCardFocused] = useState(false);
  const markInitialCardFocused = useCallback(
    () => setInitialCardFocused(true),
    [],
  );

  // Compute dominant aspect ratio from posts to size grid columns appropriately
  const dominantRatio = useMemo(() => {
    const postWithRatio = posts.find(p => p && p.aspectRatio != null);
    return postWithRatio
      ? parseAspectRatio(postWithRatio.aspectRatio, 2 / 3)
      : 2 / 3;
  }, [posts]);

  // Derive the grid from the available width and aspect ratio
  const gridAvailableWidth = windowWidth - GRID_SCREEN_PADDING * 2;
  const isLandscapeCatalog = dominantRatio > 1.2;
  const targetPosterWidth = isLandscapeCatalog ? 160 : GRID_POSTER_WIDTH;
  const minColumns = isLandscapeCatalog
    ? (windowWidth < 360 ? 1 : 2)
    : (windowWidth < 350 ? 2 : 3);
  const gridColumns = Math.max(
    minColumns,
    Math.floor(
      gridAvailableWidth / (targetPosterWidth + GRID_ITEM_MARGIN * 2),
    ),
  );
  const gridPosterWidth =
    Math.floor(gridAvailableWidth / gridColumns) - GRID_ITEM_MARGIN * 2;
  const numColumns = viewType === 1 ? gridColumns : 1;

  const isSearch = Boolean(route.params?.isSearch);
  const activeProviderValue = providerValue || provider?.value || '';

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const signal = controller.signal;

    const fetchPosts = async () => {
      if (isEnd) return;

      if (!activeProviderValue) {
        setIsLoading(false);
        return;
      }

      setIsLoading(true);

      // Promise chain instead of try/catch/finally: React Compiler skips any
      // component with a finally clause or conditionals inside a try block.
      const getNewPosts = isSearch
        ? providerManager.getSearchPosts({
            searchQuery: filter,
            page,
            providerValue: activeProviderValue,
            signal,
          })
        : providerManager.getPosts({
            filter,
            page,
            providerValue: activeProviderValue,
            signal,
          });

      await getNewPosts
        .then(newPosts => {
          if (cancelled || signal.aborted) return;

          if (!newPosts || newPosts.length === 0) {
            setIsEnd(true);
            return;
          }

          setPosts(prev => (page === 1 ? newPosts : [...prev, ...newPosts]));
        })
        .catch(error => {
          if (cancelled || signal.aborted || (error as any)?.name === 'AbortError') return;
          console.error('Error fetching posts:', error);
          setIsEnd(true);
        });

      if (!cancelled) {
        setIsLoading(false);
      }
    };

    fetchPosts();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [page, filter, activeProviderValue, isSearch]);

  const onEndReached = async () => {
    // Don't trigger more loading if we're already loading, at the end, or initial posts haven't arrived
    if (isLoading || isEnd || posts.length === 0) {
      return;
    }
    setPage(prevPage => prevPage + 1);
  };

  const skeletons: ListItem[] = Array.from({
    length: viewType === 1 ? gridColumns * 3 : 6,
  }).map((_, i) => ({ id: `skeleton-${i}`, isSkeleton: true }));
  const listData: ListItem[] =
    posts.length === 0 && isLoading ? skeletons : posts;

  const renderSkeletonItem = () => {
    const defaultSkeletonHeight = Math.round(gridPosterWidth / dominantRatio);
    const listSkeletonWidth = dominantRatio > 1.2 ? 110 : LIST_POSTER_WIDTH;
    const listSkeletonHeight = Math.round(listSkeletonWidth / dominantRatio);

    return (
      <View
        className={
          viewType === 1
            ? 'flex flex-col m-3 items-center'
            : 'flex-row m-3 items-center'
        }>
        <SkeletonLoader
          height={viewType === 1 ? defaultSkeletonHeight : listSkeletonHeight}
          width={viewType === 1 ? gridPosterWidth : listSkeletonWidth}
          marginVertical={0}
        />
        <SkeletonLoader
          height={viewType === 1 ? 12 : 18}
          width={viewType === 1 ? gridPosterWidth : '65%'}
          marginVertical={viewType === 1 ? 8 : 0}
          style={viewType === 1 ? undefined : { marginLeft: 12 }}
        />
      </View>
    );
  };

  // The footer sits outside the grid, so it is not laid out into columns.
  // Render a full row of placeholders instead of a single stray one.
  const renderLoadingMoreSkeletons = () => (
    <View className={viewType === 1 ? 'flex-row flex-wrap' : ''}>
      {Array.from({ length: viewType === 1 ? gridColumns : 2 }).map((_, i) => (
        <View key={`footer-skeleton-${i}`}>{renderSkeletonItem()}</View>
      ))}
    </View>
  );

  return (
    <ScreenSafeArea className="h-full w-full bg-m3-background p-4">
      <View className="w-full px-4 font-semibold my-6 flex-row justify-between items-center">
        <View style={{flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1}}>
          <IconButton
            icon="arrow-left"
            label="Back"
            onPress={() => navigation.goBack()}
          />
          <AppText
            role="headlineLargeEmphasized"
            numberOfLines={1}
            className="flex-1 text-m3-on-background">
            {route.params.title}
          </AppText>
        </View>
        <IconButton
          icon={viewType === 1 ? 'view-grid-outline' : 'view-list-outline'}
          label={viewType === 1 ? 'Switch to list view' : 'Switch to grid view'}
          onPress={() => {
            const newViewType = viewType === 1 ? 2 : 1;
            setViewType(newViewType);
            settingsStorage.setListViewType(newViewType);
          }}
        />
      </View>
      <View className="flex-1 w-full">
        <FlashList
          ListFooterComponent={
            <View className={posts.length > 0 && isLoading ? 'mb-16' : ''}>
              {posts.length > 0 && isLoading
                ? renderLoadingMoreSkeletons()
                : null}
              <View className="h-32" />
            </View>
          }
          data={listData}
          numColumns={numColumns}
          key={`view-type-${viewType}-${numColumns}-${Math.round(dominantRatio * 100)}`}
          contentContainerStyle={{ paddingBottom: 80 + floatingTabBarInset }}
          keyExtractor={(item, i) =>
            'isSkeleton' in item ? item.id : `${item.title}-${i}`
          }
          renderItem={({ item, index }) => {
            if ('isSkeleton' in item) {
              return renderSkeletonItem();
            }

            return (
              <ScrollListCard
                item={item}
                viewType={viewType}
                gridPosterWidth={gridPosterWidth}
                dominantRatio={dominantRatio}
                hasTVPreferredFocus={isTV && index === 0 && !initialCardFocused}
                onTVFocus={initialCardFocused ? undefined : markInitialCardFocused}
                onPress={() =>
                  navigation.navigate('Info', {
                    link: item.link,
                    provider: route.params.providerValue || provider.value,
                    poster: item?.image,
                  })
                }
              />
            );
          }}
          onEndReached={onEndReached}
          onEndReachedThreshold={0.5}
        />
        {!isLoading && posts.length === 0 ? (
          <View className="w-full h-full flex items-center justify-center">
            <AppText
              role="titleLargeEmphasized"
              className="text-center text-m3-on-surface-variant">
              No Content Found
            </AppText>
          </View>
        ) : null}
      </View>
    </ScreenSafeArea>
  );
};

export default ScrollList;
```
