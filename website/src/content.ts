export type Language = "en" | "zh";

export const rawFamilies = [
  { brand: "Canon", formats: [".cr2", ".cr3"] },
  { brand: "Sony", formats: [".arw"] },
  { brand: "Nikon", formats: [".nef", ".nrw"] },
  { brand: "Fujifilm", formats: [".raf"] },
  { brand: "Panasonic / Leica", formats: [".rw2"] },
  { brand: "Olympus / OM System", formats: [".orf"] },
  { brand: "Pentax / Ricoh", formats: [".pef"] },
  { brand: "Hasselblad", formats: [".3fr", ".fff"] },
  { brand: "DNG", formats: [".dng"] },
] as const;

export const content = {
  en: {
    nav: {
      features: "Features",
      agent: "Agent",
      formats: "Formats",
      github: "GitHub",
      discord: "Discord",
      download: "Download",
      language: "中文",
      menu: "Open navigation",
      closeMenu: "Close navigation",
    },
    hero: {
      titleLeadLines: ["Edit photos with an agent"],
      titleAccentLines: ["that shows its work."],
      description:
        "Describe the look you want. Rawer adjusts exposure, color, masks, crop, lens blur, and retouching—then teaching mode explains why the image works.",
      primaryCta: "Download Rawer",
      secondaryCta: "See how it edits",
      footnote: "macOS · Windows · Linux",
      secondaryFootnote: "Open source · Local files · Your own models",
      imageAlt: "Rawer photo editor showing light and dark interface themes",
    },
    download: {
      other: "Other downloads",
      forMac: "Download for macOS",
      forWindows: "Download for Windows",
      forLinux: "Download for Linux",
      viewRelease: "View latest release",
      loading: "Checking the latest release…",
      allReleases: "All releases",
      options: {
        macosArm64: "macOS · Apple Silicon",
        macosX64: "macOS · Intel",
        windowsExe: "Windows · x64 installer",
        windowsMsi: "Windows · x64 MSI",
        linuxAppImage: "Linux · x64 AppImage",
        linuxDeb: "Linux · amd64 .deb",
        linuxRpm: "Linux · x86_64 .rpm",
      },
    },
    trust: [
      { icon: "aperture", label: "Native RAW engine" },
      { icon: "gauge", label: "GPU realtime preview" },
      { icon: "shield", label: "Local XMP edits" },
      { icon: "sparkles", label: "Bring your own model" },
    ],
    features: {
      eyebrow: "Why Rawer",
      title: "Every tool you need. One place to think.",
      description: "Manual precision when you want it. An agent when you don't.",
      items: [
        {
          icon: "aperture",
          title: "RAW, natively",
          description:
            "Open camera originals from Canon, Sony, Nikon, Fujifilm, and more through a native RAW engine with GPU-accelerated previews.",
        },
        {
          icon: "sparkles",
          title: "Prompt-driven editing",
          description:
            "Ask for a mood, a correction, or a complete look. The agent uses the same exposure, color, mask, crop, and retouch tools you do.",
        },
        {
          icon: "graduation",
          title: "Teaching mode",
          description:
            "Learn from your own photos. Every decision comes with a reason, so the next edit is yours.",
        },
        {
          icon: "layers",
          title: "Masks with intent",
          description:
            "Paint, gradient, color, luminance, depth, subject, sky, background, people, and objects. Select precisely without breaking rhythm.",
        },
        {
          icon: "history",
          title: "Nondestructive by default",
          description:
            "Adjustments live in an XMP sidecar beside the original. Undo, redo, compare, and move between photos without locking anything in.",
        },
        {
          icon: "sliders",
          title: "Manual control",
          description:
            "Curves, color mixer with on-photo targeting, color grading, detail, optics, lens blur, calibration, and before/after compare.",
        },
      ],
    },
    agent: {
      eyebrow: "The agent",
      title: "A conversation, not a black box.",
      description:
        "Tell Rawer what you want in plain language. It translates the intent into real edits, keeps the original untouched, and can explain the reasoning behind every move.",
      promptLabel: "Your prompt",
      prompt: "Make the sky feel like late afternoon, but keep the leaves warm.",
      response:
        "I'll cool the highlights slightly, lift the oranges in the color mixer, and add a soft radial mask to keep the light on the branches.",
      adjustments: ["Exposure +0.35", "Temp −280 K", "Orange +8", "Radial mask"],
      teachingLabel: "Why it works",
      teaching:
        "Cooling the highlights separates the sky from the branches. Lifting orange keeps the leaves from going muddy, while the mask holds the light where the eye already goes.",
      note: "Teaching mode can explain any adjustment—or stay quiet and just make it.",
    },
    workflow: {
      eyebrow: "The workflow",
      title: "From RAW to ready, without leaving the frame.",
      description:
        "Stay in the image. Rawer keeps the editing flow close and the original file untouched.",
      steps: [
        {
          number: "01",
          title: "Open",
          description:
            "Work from local project folders. The original stays untouched, beside its edit.",
        },
        {
          number: "02",
          title: "Describe",
          description:
            "Write the look, attach references, and choose the model you trust for the job.",
        },
        {
          number: "03",
          title: "Refine",
          description:
            "Take over with manual tools, compare before and after, then export at the size you need.",
        },
      ],
    },
    formats: {
      eyebrow: "Supported formats",
      title: "The RAW files you actually shoot.",
      description:
        "One workspace for camera originals across nine major families—no conversion detour required.",
      note: "Export: 16-bit PNG for RAW · JPEG with resize and optional copyright metadata",
    },
    cta: {
      eyebrow: "Open source · Built for photographers",
      title: "Bring your own photos. Keep your own eye.",
      description: "Download the latest release, follow development, or build Rawer from source.",
      primary: "Get Rawer",
      secondary: "View GitHub",
    },
    footer: {
      tagline: "An agent that edits photos and teaches you along the way.",
      product: "Product",
      resources: "Resources",
      download: "Download",
      releases: "Releases",
      issues: "Issues",
      readme: "README",
      contributing: "Contributing",
      license: "License",
      acknowledgements: "Acknowledgements",
      note: "Built with care for photographers who want to understand their tools.",
    },
  },
  zh: {
    nav: {
      features: "功能",
      agent: "Agent",
      formats: "格式",
      github: "GitHub",
      discord: "Discord",
      download: "下载",
      language: "EN",
      menu: "打开导航",
      closeMenu: "关闭导航",
    },
    hero: {
      titleLeadLines: ["让 AI 修图，"],
      titleAccentLines: ["也让你看懂", "每一步。"],
      description:
        "用自然语言描述想要的效果，Rawer 会调整曝光、色彩、蒙版、裁剪、镜头模糊与修饰；教学模式会解释为什么这样处理。",
      primaryCta: "下载 Rawer",
      secondaryCta: "看看它怎么修",
      footnote: "macOS · Windows · Linux",
      secondaryFootnote: "开源 · 文件留在本地 · 支持多家模型",
      imageAlt: "Rawer 照片编辑器浅色与深色界面",
    },
    download: {
      other: "其他版本",
      forMac: "下载 macOS 版",
      forWindows: "下载 Windows 版",
      forLinux: "下载 Linux 版",
      viewRelease: "查看最新版本",
      loading: "正在获取最新版本…",
      allReleases: "全部版本",
      options: {
        macosArm64: "macOS · Apple Silicon",
        macosX64: "macOS · Intel",
        windowsExe: "Windows · x64 安装程序",
        windowsMsi: "Windows · x64 MSI",
        linuxAppImage: "Linux · x64 AppImage",
        linuxDeb: "Linux · amd64 .deb",
        linuxRpm: "Linux · x86_64 .rpm",
      },
    },
    trust: [
      { icon: "aperture", label: "原生 RAW 引擎" },
      { icon: "gauge", label: "GPU 实时预览" },
      { icon: "shield", label: "本地 XMP 编辑" },
      { icon: "sparkles", label: "支持多家模型" },
    ],
    features: {
      eyebrow: "为什么选择 Rawer",
      title: "工具都在手边，思路也在。",
      description: "想要手动精修时给你完整控制，想省事时交给 Agent。",
      items: [
        {
          icon: "aperture",
          title: "原生 RAW 显影",
          description:
            "通过原生 RAW 引擎打开佳能、索尼、尼康、富士等相机原片，并使用 GPU 加速实时预览调整效果。",
        },
        {
          icon: "sparkles",
          title: "用一句话修图",
          description:
            "描述氛围、修正方向或完整风格，Agent 会调用与你相同的曝光、色彩、蒙版、裁剪与修饰工具。",
        },
        {
          icon: "graduation",
          title: "教学模式",
          description: "结合自己的照片学习。每一步调整都有原因，下一次你就能自己完成。",
        },
        {
          icon: "layers",
          title: "有意图的蒙版",
          description:
            "画笔、渐变、颜色、明亮度、深度、主体、天空、背景、人物和物体，都可以精确选择而不打断节奏。",
        },
        {
          icon: "history",
          title: "默认非破坏性",
          description:
            "调整参数保存在原图旁的 XMP 文件中。随时撤销、重做、对比，在照片之间切换也不会锁死结果。",
        },
        {
          icon: "sliders",
          title: "完整手动控制",
          description:
            "曲线、支持画面目标调整的混色器、颜色分级、细节、光学、镜头模糊、校准与前后对比。",
        },
      ],
    },
    agent: {
      eyebrow: "Agent",
      title: "是对话，不是黑盒。",
      description:
        "用自然语言告诉 Rawer 你想要什么。它会把意图转换成真实调整，保持原图不变，也能解释每一步背后的理由。",
      promptLabel: "你的描述",
      prompt: "把天空调成傍晚的感觉，但别让叶子变冷。",
      response: "我会稍微压低高光色温，在混色器里提亮橙色，再用柔和的径向蒙版把光留在树枝上。",
      adjustments: ["曝光 +0.35", "色温 −280 K", "橙色 +8", "径向蒙版"],
      teachingLabel: "为什么有效",
      teaching:
        "降低高光色温能把天空和树枝区分开，提亮橙色可以避免叶子发灰，而蒙版把光留在视线本来就会停留的位置。",
      note: "教学模式可以解释每一步，也可以安静地只把图修好。",
    },
    workflow: {
      eyebrow: "工作流",
      title: "从 RAW 到成片，不离开画面。",
      description: "留在照片里完成编辑，Rawer 让流程保持紧凑，也让原始文件保持干净。",
      steps: [
        {
          number: "01",
          title: "打开",
          description: "从本地项目文件夹开始，原片保持不变，和编辑结果放在一起。",
        },
        {
          number: "02",
          title: "描述",
          description: "写下想要的效果、附上参考图，并选择你信任的模型。",
        },
        {
          number: "03",
          title: "精修",
          description: "接回手动工具，进行前后对比，再按需要的尺寸导出。",
        },
      ],
    },
    formats: {
      eyebrow: "支持格式",
      title: "你实际会拍的 RAW 文件。",
      description: "九大相机家族的原片都可以在同一个工作区里打开，不必先转格式。",
      note: "导出：RAW 支持 16 位 PNG · JPEG 可调整尺寸并写入版权信息",
    },
    cta: {
      eyebrow: "开源 · 为摄影师打造",
      title: "带你自己的照片，保留你自己的眼光。",
      description: "下载最新版本，关注开发进度，或者直接从源码构建 Rawer。",
      primary: "获取 Rawer",
      secondary: "访问 GitHub",
    },
    footer: {
      tagline: "会修图，也会教你修图的 Agent。",
      product: "产品",
      resources: "资源",
      download: "下载",
      releases: "版本发布",
      issues: "问题反馈",
      readme: "项目说明",
      contributing: "参与贡献",
      license: "许可证",
      acknowledgements: "鸣谢",
      note: "为想真正理解工具的摄影师而做。",
    },
  },
} as const;
