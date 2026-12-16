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
import { extensionStorage, settingsStorage } from '../lib/storage';
import { FlashList } from '@shopify/flash-list';
import { BlurView } from 'expo-blur';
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

const VEGA_ASSETS =
  'https://cdn.jsdelivr.net/gh/Zenda-Cross/vega-providers@main/assets';
const CNC_LOGOS =
  'https://cdn.jsdelivr.net/gh/NivinCNC/CNCVerse-Cloud-Stream-Extension@master/Logos';

const REAL_PROVIDER_LOGOS: Array<{ match: RegExp; url: string; accent: string }> = [
  { match: /netflix|\bnf\b/i, url: `${VEGA_ASSETS}/netflixMirror.webp`, accent: '#E50914' },
  { match: /hotstar|jiohotstar|disney/i, url: `${VEGA_ASSETS}/disneyMirror.webp`, accent: '#2563EB' },
  { match: /prime|amazon/i, url: `${VEGA_ASSETS}/primeMirror.webp`, accent: '#00A8E1' },
  { match: /castle/i, url: `${CNC_LOGOS}/CastleTvProvider/icon.png`, accent: '#8B5CF6' },
  { match: /moviebox\s*(in|india)/i, url: `${CNC_LOGOS}/MovieBoxProviderIN/icon.png`, accent: '#F59E0B' },
  { match: /moviebox/i, url: `${CNC_LOGOS}/MovieBoxProvider/icon.png`, accent: '#E11D48' },
  { match: /rog\s*movies|lux\s*movies/i, url: `${VEGA_ASSETS}/luxMovies.png`, accent: '#38BDF8' },
  { match: /hdhub4u/i, url: `${VEGA_ASSETS}/hdhub4u.png`, accent: '#F59E0B' },
  { match: /movies4u/i, url: `${VEGA_ASSETS}/movies4u.png`, accent: '#EF4444' },
  { match: /moviesdrive/i, url: `${VEGA_ASSETS}/drive.png`, accent: '#22C55E' },
  { match: /multimovies/i, url: `${VEGA_ASSETS}/multi.png`, accent: '#A855F7' },
  { match: /4khdhub/i, url: `${VEGA_ASSETS}/4khdhub.png`, accent: '#F59E0B' },
  { match: /world4u/i, url: `${VEGA_ASSETS}/world4u.png`, accent: '#38BDF8' },
  { match: /katmovies/i, url: `${VEGA_ASSETS}/katmovies.png`, accent: '#EC4899' },
  { match: /moviesmod/i, url: `${VEGA_ASSETS}/mod.png`, accent: '#22C55E' },
  { match: /uhdmovies/i, url: `${VEGA_ASSETS}/uhd.webp`, accent: '#3B82F6' },
  { match: /topmovies/i, url: `${VEGA_ASSETS}/topmovies.png`, accent: '#F59E0B' },
  { match: /extraflix/i, url: `${VEGA_ASSETS}/extraflix.png`, accent: '#EF4444' },
  { match: /kmmovies/i, url: `${VEGA_ASSETS}/kmMovies.png`, accent: '#38BDF8' },
  { match: /eonmovies/i, url: `${VEGA_ASSETS}/eonMovies.png`, accent: '#A855F7' },
  { match: /zeefliz/i, url: `${VEGA_ASSETS}/zeefliz.jpg`, accent: '#EC4899' },
  { match: /gokuhd/i, url: `${VEGA_ASSETS}/gokuHD.png`, accent: '#F97316' },
  { match: /dramacool/i, url: `${VEGA_ASSETS}/dramacool.png`, accent: '#10B981' },
  { match: /kisskh/i, url: `${VEGA_ASSETS}/kissKh.png`, accent: '#F472B6' },
  { match: /cinefreak/i, url: `${VEGA_ASSETS}/cinefreak.png`, accent: '#EF4444' },
  { match: /animesalt/i, url: `${VEGA_ASSETS}/animesalt.png`, accent: '#38BDF8' },
  { match: /animeworld/i, url: `${VEGA_ASSETS}/animeworld.png`, accent: '#8B5CF6' },
  { match: /kickassanime/i, url: `${VEGA_ASSETS}/kickAssAnime.png`, accent: '#F59E0B' },
  { match: /anidream/i, url: `${VEGA_ASSETS}/aniDream.png`, accent: '#EC4899' },
  { match: /kartoons/i, url: `${VEGA_ASSETS}/kartoons.png`, accent: '#F59E0B' },
  { match: /torrentio/i, url: `${VEGA_ASSETS}/torrentio.png`, accent: '#8B5CF6' },
  { match: /1flex/i, url: `${VEGA_ASSETS}/1flex.png`, accent: '#22C55E' },
  { match: /joya9tv/i, url: `${VEGA_ASSETS}/Joya9tv.png`, accent: '#F59E0B' },
  { match: /sonyliv|sony/i, url: `${CNC_LOGOS}/SonyLIVProvider/logo.png`, accent: '#F59E0B' },
  { match: /jiotv|jiocinema|\bjio\b/i, url: `${CNC_LOGOS}/JioTVPlusProvider/logo.png`, accent: '#EC4899' },
  { match: /zee5|\bzee\b/i, url: 'https://www.google.com/s2/favicons?domain=zee5.com&sz=128', accent: '#A855F7' },
  { match: /apple/i, url: 'https://www.google.com/s2/favicons?domain=tv.apple.com&sz=128', accent: '#A1A1AA' },
  { match: /hbo|\bmax\b/i, url: 'https://www.google.com/s2/favicons?domain=max.com&sz=128', accent: '#3B82F6' },
  { match: /crunchyroll/i, url: 'https://www.google.com/s2/favicons?domain=crunchyroll.com&sz=128', accent: '#F47521' },
  { match: /hulu/i, url: 'https://www.google.com/s2/favicons?domain=hulu.com&sz=128', accent: '#1CE783' },
  { match: /paramount/i, url: 'https://www.google.com/s2/favicons?domain=paramountplus.com&sz=128', accent: '#0064FF' },
  { match: /aha/i, url: 'https://www.google.com/s2/favicons?domain=aha.video&sz=128', accent: '#FF6D00' },
  { match: /hoichoi/i, url: 'https://www.google.com/s2/favicons?domain=hoichoi.tv&sz=128', accent: '#EF4444' },
  { match: /sun\s*nxt|sunnxt/i, url: 'https://www.google.com/s2/favicons?domain=sunnxt.com&sz=128', accent: '#F59E0B' },
  { match: /doflix|dooflix/i, url: `${CNC_LOGOS}/DoFlixProvider/icon.png`, accent: '#EF4444' },
  { match: /pikashow/i, url: `${CNC_LOGOS}/PikashowProvider/logo.png`, accent: '#38BDF8' },
  { match: /movieplus/i, url: `${CNC_LOGOS}/MoviePlusProvider/icon.png`, accent: '#22C55E' },
  { match: /moviezwap/i, url: `${CNC_LOGOS}/MoviezwapProvider/icon.png`, accent: '#38BDF8' },
  { match: /movielink/i, url: `${CNC_LOGOS}/movielinkbd.webp`, accent: '#60A5FA' },
  { match: /mlsbd/i, url: `${CNC_LOGOS}/MLSBD-Logo.png`, accent: '#F59E0B' },
  { match: /einthusan/i, url: `${CNC_LOGOS}/EinthusanProvider/icon.png`, accent: '#F97316' },
  { match: /playfy/i, url: `${CNC_LOGOS}/PlayFyTvProvider/playfy-tv-4.webp`, accent: '#10B981' },
  { match: /playztv|playz/i, url: `${CNC_LOGOS}/PlayZTVProvider/logo.jpg`, accent: '#3B82F6' },
  { match: /tamildhool/i, url: `${CNC_LOGOS}/TamilDhoolProvider/icon.png`, accent: '#F59E0B' },
  { match: /tamilultra/i, url: `${CNC_LOGOS}/TamilUltraProvider/icon.png`, accent: '#EF4444' },
  { match: /easyplay/i, url: `${CNC_LOGOS}/EasyPlayProvider/icon.png`, accent: '#22C55E' },
  { match: /clown/i, url: `${CNC_LOGOS}/ClownIPTVProvider/icon.png`, accent: '#EC4899' },
  { match: /rtally/i, url: `${CNC_LOGOS}/Rtally/icon.png`, accent: '#38BDF8' },
  { match: /cnc\s*verse|cncverse/i, url: `${CNC_LOGOS}/CNC%20Verse/icon.png`, accent: '#8B5CF6' },
  { match: /mx\s*player|mxplayer/i, url: `${VEGA_ASSETS}/mxplayer.png`, accent: '#0078FF' },
  { match: /youtube|\byt\b/i, url: `${VEGA_ASSETS}/youtube.png`, accent: '#FF0000' },
  { match: /showbox/i, url: `${VEGA_ASSETS}/showbox.png`, accent: '#38BDF8' },
  { match: /cinevood/i, url: `${VEGA_ASSETS}/1cinevood.png`, accent: '#F59E0B' },
  { match: /anikoto/i, url: `${VEGA_ASSETS}/anikoto.png`, accent: '#A855F7' },
  { match: /vegamovies/i, url: 'https://cdn.jsdelivr.net/gh/SaurabhKaperwan/CSX@master/VegaMovies/icon.jpg', accent: '#EF4444' },
  { match: /streamflix/i, url: 'https://play-lh.googleusercontent.com/7geBQBtW_yN70BU81Oi2SoZvYsj5VoYrI4FmUNdqWQlchtExJb7XE_1BQysGzgJ6mBU', accent: '#E50914' },
  { match: /bilibili/i, url: 'https://play-lh.googleusercontent.com/G9s84Cm1TDnKDX2P8nipS_s60cuCnYtjBRRLespF8nivjXmbV9tF1fY37clZhXMLaA', accent: '#FB7299' },
  { match: /\bxon\b/i, url: 'https://play-lh.googleusercontent.com/zVq_wAus2snoO-ggyI6IomlsCzfybAozQOGYpBrv71r1--rOYOYWsr_N7DWwVp9t7ro=s248-rw', accent: '#38BDF8' },
  { match: /cricify|cricfy/i, url: 'https://cricfy.pro/wp-content/uploads/2024/11/cropped-cricfytv-2.png', accent: '#22C55E' },
  { match: /cinedoze/i, url: 'https://cinedoze.tv/wp-content/uploads/2024/05/CineDoze.Com-Logo.png', accent: '#F59E0B' },
];

const FALLBACK_ACCENTS = ['#38BDF8', '#A855F7', '#10B981', '#F59E0B', '#FB7185'];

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

function normalizeProviderKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/mirror|provider|app|web/g, '')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

function resolveProviderLogo(
  sourceName: string,
  installedIcons: Map<string, string>,
): { url: string | null; accent: string } {
  // 1. Check verified CNCVerse / Vega / OTT real logo map first for exact matches
  for (const entry of REAL_PROVIDER_LOGOS) {
    if (entry.match.test(sourceName)) {
      return { url: entry.url, accent: entry.accent };
    }
  }

  // 2. Check installed Vega providers' own icons dynamically
  const norm = normalizeProviderKey(sourceName);
  if (norm) {
    const direct = installedIcons.get(norm);
    if (direct) {
      return { url: direct, accent: '#60A5FA' };
    }
    for (const [key, iconUrl] of installedIcons.entries()) {
      if (key.length >= 3 && (norm.includes(key) || key.includes(norm))) {
        return { url: iconUrl, accent: '#60A5FA' };
      }
    }
  }

  // 3. Deterministic accent color for fallback monogram
  let hash = 0;
  for (let i = 0; i < sourceName.length; i++) {
    hash = (hash * 31 + sourceName.charCodeAt(i)) % FALLBACK_ACCENTS.length;
  }
  return {
    url: null,
    accent: FALLBACK_ACCENTS[Math.abs(hash) % FALLBACK_ACCENTS.length],
  };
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

const ProviderSourceLogo = memo(({
  sourceName,
  logoUrl,
  accent,
  size = 48,
}: {
  sourceName: string;
  logoUrl: string | null;
  accent: string;
  size?: number;
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logoUrl]);

  const showImage = Boolean(logoUrl) && !failed;
  const radius = Math.max(6, Math.round(size * 0.25));

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: '#16161A',
        borderWidth: size >= 40 ? 1.25 : 1,
        borderColor: accent,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      {showImage ? (
        <Image
          source={{ uri: logoUrl! }}
          resizeMode="cover"
          onError={() => setFailed(true)}
          style={{ width: '100%', height: '100%' }}
        />
      ) : (
        <AppText
          role="labelSmallEmphasized"
          numberOfLines={1}
          style={{
            color: accent,
            fontWeight: '900',
            fontSize: size >= 40 ? 13 : 9.5,
            letterSpacing: 0.4,
          }}>
          {getSourceInitials(sourceName)}
        </AppText>
      )}
    </View>
  );
});

const ScrollListCard = memo(({
  item,
  viewType,
  gridPosterWidth,
  dominantRatio,
  installedIcons,
  hasTVPreferredFocus,
  onPress,
  onTVFocus,
}: {
  item: Post;
  viewType: number;
  gridPosterWidth: number;
  dominantRatio: number;
  installedIcons: Map<string, string>;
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
  const resolvedLogo =
    sourceName.length > 0
      ? resolveProviderLogo(sourceName, installedIcons)
      : null;

  const listWidth = itemRatio > 1.2 ? 110 : LIST_POSTER_WIDTH;
  const listHeight = Math.round(listWidth / itemRatio);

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
        {isLive ? (
          <View
            style={{
              position: 'absolute',
              top: 5,
              left: 5,
              borderRadius: 5,
              overflow: 'hidden',
              zIndex: 10,
              elevation: 6,
              backgroundColor: '#DC2626',
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.35,
              shadowRadius: 4,
            }}>
            <BlurView
              intensity={45}
              tint="systemMaterialDark"
              style={{
                backgroundColor: 'rgba(220, 38, 38, 0.85)',
                paddingHorizontal: 6,
                paddingVertical: 2,
              }}>
              <AppText
                role="labelSmallEmphasized"
                numberOfLines={1}
                style={{
                  color: '#FFFFFF',
                  fontWeight: '800',
                  fontSize: 9,
                  letterSpacing: 0.5,
                }}>
                LIVE
              </AppText>
            </BlurView>
          </View>
        ) : null}
        {viewType === 1 && sourceName.length > 0 && resolvedLogo ? (
          <View
            style={{
              position: 'absolute',
              top: 5,
              right: 5,
              zIndex: 10,
              elevation: 6,
              shadowColor: '#000',
              shadowOffset: { width: 0, height: 2 },
              shadowOpacity: 0.55,
              shadowRadius: 4,
            }}>
            <ProviderSourceLogo
              sourceName={sourceName}
              logoUrl={resolvedLogo.url}
              accent={resolvedLogo.accent}
              size={26}
            />
          </View>
        ) : null}
      </View>
      {viewType === 1 ? (
        <View style={{ width: gridPosterWidth, marginTop: 6, alignItems: 'center' }}>
          <AppText
            role="bodySmall"
            numberOfLines={2}
            className={`text-center text-m3-on-surface ${isFocused ? 'font-bold' : ''}`}>
            {item.title}
          </AppText>
          {sourceName.length > 0 && resolvedLogo ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 4,
                paddingHorizontal: 6,
                paddingVertical: 1.5,
                borderRadius: 999,
                backgroundColor: 'rgba(255, 255, 255, 0.07)',
                borderWidth: 0.8,
                borderColor: resolvedLogo.accent,
                maxWidth: gridPosterWidth,
              }}>
              <View
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 999,
                  backgroundColor: resolvedLogo.accent,
                  marginRight: 4,
                }}
              />
              <AppText
                role="labelSmallEmphasized"
                numberOfLines={1}
                ellipsizeMode="tail"
                style={{
                  color: '#E5E7EB',
                  fontSize: 9,
                  fontWeight: '700',
                  letterSpacing: 0.65,
                  flexShrink: 1,
                }}>
                {sourceName.toUpperCase()}
              </AppText>
            </View>
          ) : null}
        </View>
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
            {sourceName.length > 0 && resolvedLogo ? (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  marginTop: 6,
                }}>
                <View
                  style={{
                    backgroundColor: 'rgba(255, 255, 255, 0.08)',
                    borderColor: resolvedLogo.accent,
                    borderWidth: 1,
                    borderRadius: 6,
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                  }}>
                  <AppText
                    role="labelSmallEmphasized"
                    numberOfLines={1}
                    style={{
                      color: '#FFFFFF',
                      fontSize: 10.5,
                      fontWeight: '700',
                      letterSpacing: 0.5,
                    }}>
                    {sourceName.toUpperCase()}
                  </AppText>
                </View>
              </View>
            ) : null}
          </View>
          {sourceName.length > 0 && resolvedLogo ? (
            <ProviderSourceLogo
              sourceName={sourceName}
              logoUrl={resolvedLogo.url}
              accent={resolvedLogo.accent}
              size={48}
            />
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
  const [retryCount, setRetryCount] = useState<number>(0);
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

  // Build a lookup map of installed Vega providers' own icons so any matching source
  // can automatically reuse the icon already present in the app.
  const installedIcons = useMemo(() => {
    const map = new Map<string, string>();
    const installed = extensionStorage.getInstalledProviders() || [];
    for (const ext of installed) {
      const icon = typeof ext?.icon === 'string' ? ext.icon.trim() : '';
      if (!icon) continue;
      if (ext.display_name) {
        const k1 = normalizeProviderKey(ext.display_name);
        if (k1) map.set(k1, icon);
      }
      if (ext.value) {
        const k2 = normalizeProviderKey(ext.value);
        if (k2) map.set(k2, icon);
      }
    }
    return map;
  }, []);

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

  const handleRetry = useCallback(() => {
    setPosts([]);
    setPage(1);
    setIsEnd(false);
    setIsLoading(true);
    setRetryCount(prev => prev + 1);
  }, []);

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
  }, [page, filter, activeProviderValue, isSearch, retryCount]);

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
                installedIcons={installedIcons}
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
          <View className="w-full h-full flex items-center justify-center" style={{ gap: 12 }}>
            <AppText
              role="titleLargeEmphasized"
              className="text-center text-m3-on-surface-variant">
              No Content Found
            </AppText>
            <Pressable
              onPress={handleRetry}
              style={{
                paddingHorizontal: 18,
                paddingVertical: 9,
                borderRadius: 999,
                backgroundColor: colors.primaryContainer,
              }}>
              <AppText
                role="labelLargeEmphasized"
                style={{ color: colors.onPrimaryContainer, fontWeight: '700' }}>
                Retry Search
              </AppText>
            </Pressable>
          </View>
        ) : null}
      </View>
    </ScreenSafeArea>
  );
};

export default ScrollList;
