import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

/**
 * 构建版本号：报告里要带它，否则跨版本的数据混在一起比。
 *
 * 从 package.json 读，而不是读 git —— 发布产物是从 `_publish/` 发出去的，
 * 工作区和线上跑的东西不一定对得上；version 至少是个人工承诺过的标签。
 */
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as {
  version?: string;
};

/**
 * 发布环境会注入 PORT，反向代理按这个端口找服务，
 * 所以端口必须跟着 PORT 走，不能写死。
 *
 * host 分两种：
 *   - 沙箱/线上：必须绑 0.0.0.0，否则反代进不来；
 *   - 本机开发：只绑 127.0.0.1，不把开发服务暴露到局域网。
 * 用「有没有 PORT」来区分这两种场景，不需要额外开关。
 */
const inSandbox = !!process.env.PORT;
const port = Number(process.env.PORT) || 5178;
const host = inSandbox ? '0.0.0.0' : '127.0.0.1';
const appChannel = process.env.WARCHESS_CHANNEL === 'beta' ? 'beta' : 'prod';
const appApiPrefix = (process.env.WARCHESS_API_PREFIX ?? '').trim().replace(/\/+$/, '');

export default defineConfig({
  // 相对路径：部署到任何子目录都不会 404
  base: './',
  define: {
    // 用法见 src/core/build-info.ts 与 src/core/channel.ts：脚本/Node 侧会兜底
    __APP_VERSION__: JSON.stringify(pkg.version ?? 'dev'),
    __APP_CHANNEL__: JSON.stringify(appChannel),
    __APP_API_PREFIX__: JSON.stringify(appApiPrefix),
  },
  build: {
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: ['index.html', 'progress.html'],
      output: {
        // 按无环领域拆分为可长期 immutable 缓存的并行分片：
        // 1) 重型扩展画笔（修真/黑暗动乱/收容）与整套斜俯视兵种美术（art-units）随画布/扩展按需异步加载；
        // 2) 规则扩展数据、肉鸽核心、战斗动效与第三方依赖分离，发版仅重下变更分片。
        manualChunks(id) {
          const norm = id.replace(/\\/g, '/');
          if (norm.includes('/node_modules/')) return 'vendor';
          if (norm.includes('/src/ui/dark-turmoil/')) return 'art-dark-turmoil';
          if (norm.includes('/src/ui/cultivation/')) return 'art-cultivation';
          if (norm.includes('/src/ui/containment/')) return 'art-containment';
          if (norm.includes('/src/ui/angled-units') ||
              norm.includes('/src/ui/angled-unit-outline') ||
              norm.includes('/src/ui/board-city-art')) {
            return 'art-units';
          }
          if (norm.includes('/src/ui/combat-')) return 'art-combat';
          if (norm.includes('/src/core/roguelike')) return 'core-roguelike';
          if (norm.includes('/src/core/dark-turmoil') ||
              norm.includes('/src/core/cultivation') ||
              norm.includes('/src/core/containment') ||
              norm.includes('/src/core/fantasy') ||
              norm.includes('/src/core/space') ||
              norm.includes('/src/core/era-arms') ||
              norm.includes('/src/core/seasons')) {
            return 'core-expansions';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    host,
    port,
    // 端口被占用时直接报错，而不是悄悄换一个让人找不着
    strictPort: true,
    // 反代过来的 Host 头跟本机不一样，不放开会被 Vite 挡掉
    allowedHosts: true,
  },
  preview: {
    host,
    port,
    strictPort: true,
    allowedHosts: true,
  },
});
