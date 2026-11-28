/**
 * Mobil uygulama: sitenin tamamını (müşteri paneli ve ekip paneli) uygulama içinde açar.
 * Giriş, 2FA, barkod okutma (kamera), etiket PDF'leri ve belge yükleme sitedeki gibi çalışır.
 * Oturum çerezi cihazda WebView'in kendi deposunda tutulur; uygulama ayrıca parola saklamaz.
 */
import Constants from "expo-constants";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { WebView, type WebViewNavigation } from "react-native-webview";
import { classifyUrl } from "./src/links";

const SITE_URL = (
  process.env.EXPO_PUBLIC_SITE_URL ??
  (Constants.expoConfig?.extra?.siteUrl as string | undefined) ??
  "https://avrupadasat-demo.vercel.app"
).replace(/\/+$/, "");
const START_URL = `${SITE_URL}/panel`;
const APP_VERSION = Constants.expoConfig?.version ?? "1.0.0";

const C = { navy: "#101b35", p: "#2457e8", ink: "#0b1324", mute: "#5b6478", bg: "#f6f7fb" };

export default function App() {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={s.root} edges={["top", "bottom"]}>
        <StatusBar style="dark" />
        <Shell />
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function Shell() {
  const web = useRef<WebView | null>(null);
  const canGoBack = useRef(false);
  const [progress, setProgress] = useState(0);
  const [failed, setFailed] = useState(false);
  const [key, setKey] = useState(0);

  // Android geri tuşu: sayfa geçmişinde geri git, en başta uygulamadan çık
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (canGoBack.current) {
        web.current?.goBack();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, []);

  const onNav = useCallback((n: WebViewNavigation) => {
    canGoBack.current = n.canGoBack;
  }, []);

  const allow = useCallback((req: { url: string }) => {
    const action = classifyUrl(req.url, SITE_URL);
    if (action === "inside") return true;
    if (action === "external") void Linking.openURL(req.url).catch(() => undefined);
    return false;
  }, []);

  if (failed)
    return (
      <View style={s.center}>
        <Text style={s.title}>Bağlantı kurulamadı</Text>
        <Text style={s.text}>İnternet bağlantınızı kontrol edip tekrar deneyin.</Text>
        <Pressable
          accessibilityRole="button"
          style={({ pressed }) => [s.btn, pressed && { opacity: 0.8 }]}
          onPress={() => {
            setFailed(false);
            setKey((k) => k + 1);
          }}
        >
          <Text style={s.btnText}>Tekrar dene</Text>
        </Pressable>
      </View>
    );

  return (
    <View style={s.root}>
      {progress > 0 && progress < 1 && (
        <View style={s.barTrack} accessibilityElementsHidden>
          <View style={[s.bar, { width: `${Math.round(progress * 100)}%` }]} />
        </View>
      )}
      <WebView
        key={key}
        // react-native-webview sınıf tiplerinin ref imzası React 19 tipleriyle çakışıyor
        ref={web as never}
        source={{ uri: START_URL }}
        style={s.web}
        originWhitelist={["https://*", "http://*", "about:*", "tel:*", "mailto:*"]}
        onShouldStartLoadWithRequest={allow}
        onNavigationStateChange={onNav}
        onLoadProgress={(e: { nativeEvent: { progress: number } }) =>
          setProgress(e.nativeEvent.progress)
        }
        onLoadEnd={() => setProgress(1)}
        onError={() => setFailed(true)}
        onRenderProcessGone={() => setKey((k) => k + 1)}
        onContentProcessDidTerminate={() => web.current?.reload()}
        startInLoadingState
        renderLoading={() => (
          <View style={[StyleSheet.absoluteFill, s.center]}>
            <ActivityIndicator color={C.p} size="large" />
          </View>
        )}
        // Oturum çerezi ve sayfa tercihleri (dil, menü daraltma) kalıcı olsun
        domStorageEnabled
        sharedCookiesEnabled
        thirdPartyCookiesEnabled={false}
        // target=_blank (etiket PDF'i vb.) aynı pencerede açılır; PDF indirilir
        setSupportMultipleWindows={false}
        // Barkod okutma: kamera izni yalnız sitenin kendisi için verilir
        mediaCapturePermissionGrantType="grantIfSameHostElsePrompt"
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        // Belge ve görsel yükleme
        allowFileAccess={false}
        allowFileAccessFromFileURLs={false}
        allowUniversalAccessFromFileURLs={false}
        mixedContentMode="never"
        textZoom={100}
        setBuiltInZoomControls={false}
        allowsBackForwardNavigationGestures
        pullToRefreshEnabled
        applicationNameForUserAgent={`AvrupadasatApp/${APP_VERSION}`}
        downloadingMessage="İndiriliyor…"
        lackPermissionToDownloadMessage="Dosyayı indirmek için depolama izni gerekiyor."
      />
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#fff" },
  web: { flex: 1, backgroundColor: C.bg },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: 32,
    backgroundColor: "#fff",
  },
  title: { fontSize: 20, fontWeight: "600", color: C.ink, marginBottom: 8 },
  text: { fontSize: 15, color: C.mute, textAlign: "center", marginBottom: 20 },
  btn: { backgroundColor: C.p, borderRadius: 10, paddingHorizontal: 22, paddingVertical: 12 },
  btnText: { color: "#fff", fontSize: 15, fontWeight: "600" },
  barTrack: { height: 2, backgroundColor: "transparent" },
  bar: { height: 2, backgroundColor: C.p },
});
