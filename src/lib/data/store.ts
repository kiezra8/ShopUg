import { Category, PlatformSettings } from "@/types/marketplace";

export const CATEGORIES: Category[] = [
  {
    id: "cat-1",
    name: "Fashion & Clothing",
    slug: "fashion-clothing",
    description: "Authentic Ugandan kitenge, contemporary fashion, traditional attire, and activewear.",
    icon_name: "Shirt",
    display_order: 1,
    subcategories: [
      { id: "sub-1-1", category_id: "cat-1", name: "Men's Clothing", slug: "mens-clothing", description: "Shirts, trousers, and jackets crafted in Uganda", display_order: 1 },
      { id: "sub-1-2", category_id: "cat-1", name: "Women's Clothing", slug: "womens-clothing", description: "Dresses, blouses, skirts, and tailored Ugandan outfits", display_order: 2 },
      { id: "sub-1-3", category_id: "cat-1", name: "Children's Clothing", slug: "childrens-clothing", description: "Comfortable, durable outfits made for children", display_order: 3 },
      { id: "sub-1-4", category_id: "cat-1", name: "Traditional Wear", slug: "traditional-wear", description: "Gomesi, Kanzu, barkcloth, and cultural regalia", display_order: 4 },
      { id: "sub-1-5", category_id: "cat-1", name: "Sportswear", slug: "sportswear", description: "Ugandan athletics gear, football kits, and workout wear", display_order: 5 },
    ],
  },
  {
    id: "cat-2",
    name: "Bags & Accessories",
    slug: "bags-accessories",
    description: "Handcrafted Ugandan leather bags, beaded jewelry, belts, and timepieces.",
    icon_name: "ShoppingBag",
    display_order: 2,
    subcategories: [
      { id: "sub-2-1", category_id: "cat-2", name: "Handbags", slug: "handbags", description: "Ugandan leather and kitenge shoulder bags", display_order: 1 },
      { id: "sub-2-2", category_id: "cat-2", name: "Backpacks", slug: "backpacks", description: "Handcrafted durable backpacks for school and travel", display_order: 2 },
      { id: "sub-2-3", category_id: "cat-2", name: "Jewellery", slug: "jewellery", description: "Handmade brass, horn, beadwork, and precious stone jewelry", display_order: 3 },
      { id: "sub-2-4", category_id: "cat-2", name: "Belts", slug: "belts", description: "Genuine Ugandan cowhide leather belts", display_order: 4 },
      { id: "sub-2-5", category_id: "cat-2", name: "Watches", slug: "watches", description: "Handcrafted wooden and leather-strap timepieces", display_order: 5 },
    ],
  },
  {
    id: "cat-3",
    name: "Arts & Crafts",
    slug: "arts-crafts",
    description: "Handwoven raffia baskets, original oil paintings, pottery, and cultural treasures.",
    icon_name: "Palette",
    display_order: 3,
    subcategories: [
      { id: "sub-3-1", category_id: "cat-3", name: "Handmade Crafts", slug: "handmade-crafts", description: "Wood carvings, barkcloth creations, and woven art", display_order: 1 },
      { id: "sub-3-2", category_id: "cat-3", name: "Paintings", slug: "paintings", description: "Original canvas paintings from celebrated Ugandan artists", display_order: 2 },
      { id: "sub-3-3", category_id: "cat-3", name: "Baskets", slug: "baskets", description: "Traditional sweetgrass and banana fiber woven baskets", display_order: 3 },
      { id: "sub-3-4", category_id: "cat-3", name: "Pottery", slug: "pottery", description: "Terracotta vases, decorative bowls, and ceramic art", display_order: 4 },
      { id: "sub-3-5", category_id: "cat-3", name: "Cultural Products", slug: "cultural-products", description: "Drums, musical instruments, and traditional artifacts", display_order: 5 },
    ],
  },
  {
    id: "cat-4",
    name: "Food & Beverages",
    slug: "food-beverages",
    description: "Direct-from-source Ugandan coffee, organic Rwenzori honey, spices, and dried fruits.",
    icon_name: "Coffee",
    display_order: 4,
    subcategories: [
      { id: "sub-4-1", category_id: "cat-4", name: "Coffee", slug: "coffee", description: "Single-origin Arabica & Robusta roasted coffee beans", display_order: 1 },
      { id: "sub-4-2", category_id: "cat-4", name: "Tea", slug: "tea", description: "Premium estate black, ginger, and herbal Ugandan teas", display_order: 2 },
      { id: "sub-4-3", category_id: "cat-4", name: "Honey", slug: "honey", description: "100% pure raw wild bee honey from West Nile & Rwenzori", display_order: 3 },
      { id: "sub-4-4", category_id: "cat-4", name: "Snacks", slug: "snacks", description: "Dried jackfruit, simsim snacks, roasted groundnuts, and crisps", display_order: 4 },
      { id: "sub-4-5", category_id: "cat-4", name: "Processed Foods", slug: "processed-foods", description: "Pure peanut butter, chili paste, mango jam, and flours", display_order: 5 },
    ],
  },
  {
    id: "cat-5",
    name: "Beauty & Personal Care",
    slug: "beauty-personal-care",
    description: "Nilotica shea butter from Northern Uganda, organic soaps, oils, and herbal cosmetics.",
    icon_name: "Sparkles",
    display_order: 5,
    subcategories: [
      { id: "sub-5-1", category_id: "cat-5", name: "Skincare", slug: "skincare", description: "Cold-pressed shea body butters and facial serums", display_order: 1 },
      { id: "sub-5-2", category_id: "cat-5", name: "Haircare", slug: "haircare", description: "Castor oils, chebe butter, and herbal scalp treatments", display_order: 2 },
      { id: "sub-5-3", category_id: "cat-5", name: "Cosmetics", slug: "cosmetics", description: "Locally formulated lip glosses, foundations, and powders", display_order: 3 },
      { id: "sub-5-4", category_id: "cat-5", name: "Soaps", slug: "soaps", description: "Handmade honey, moringa, neem, and coffee bar soaps", display_order: 4 },
      { id: "sub-5-5", category_id: "cat-5", name: "Natural Beauty Products", slug: "natural-beauty", description: "Organic beeswax lip balms and botanical scents", display_order: 5 },
    ],
  },
  {
    id: "cat-6",
    name: "Home & Living",
    slug: "home-living",
    description: "Solid hardwood mahogany furniture, kitchenware, handwoven rugs, and bedding.",
    icon_name: "Home",
    display_order: 6,
    subcategories: [
      { id: "sub-6-1", category_id: "cat-6", name: "Furniture", slug: "furniture", description: "Ugandan teak, mahogany, and eucalyptus handcrafted furniture", display_order: 1 },
      { id: "sub-6-2", category_id: "cat-6", name: "Kitchenware", slug: "kitchenware", description: "Wooden chopping boards, clay cookware, and cutlery", display_order: 2 },
      { id: "sub-6-3", category_id: "cat-6", name: "Home Decoration", slug: "home-decoration", description: "Wall hangings, barkcloth cushions, and lampshades", display_order: 3 },
      { id: "sub-6-4", category_id: "cat-6", name: "Bedding", slug: "bedding", description: "Ugandan cotton bedsheets, duvets, and pillows", display_order: 4 },
      { id: "sub-6-5", category_id: "cat-6", name: "Household Products", slug: "household-products", description: "Cleaning solutions, baskets, and storage boxes", display_order: 5 },
    ],
  },
  {
    id: "cat-7",
    name: "Electronics & Technology",
    slug: "electronics-technology",
    description: "Locally assembled solar systems, phone accessories, power banks, and computer gadgets.",
    icon_name: "Cpu",
    display_order: 7,
    subcategories: [
      { id: "sub-7-1", category_id: "cat-7", name: "Electronics", slug: "electronics", description: "Solar home inverters, radios, and energy solutions", display_order: 1 },
      { id: "sub-7-2", category_id: "cat-7", name: "Phone Accessories", slug: "phone-accessories", description: "Ugandan-themed protective cases, cables, and chargers", display_order: 2 },
      { id: "sub-7-3", category_id: "cat-7", name: "Computer Accessories", slug: "computer-accessories", description: "Mouse pads, laptop sleeves, and stands", display_order: 3 },
      { id: "sub-7-4", category_id: "cat-7", name: "Gadgets", slug: "gadgets", description: "LED desk lights, smart plugs, and audio devices", display_order: 4 },
      { id: "sub-7-5", category_id: "cat-7", name: "Locally Assembled Technology", slug: "locally-assembled-tech", description: "Assembled solar chargers, IoT monitors, and battery packs", display_order: 5 },
    ],
  },
  {
    id: "cat-8",
    name: "Agriculture & Farm Products",
    slug: "agriculture-farm-products",
    description: "Fresh Ugandan produce, certified seeds, organic fertilizers, and farm equipment.",
    icon_name: "Sprout",
    display_order: 8,
    subcategories: [
      { id: "sub-8-1", category_id: "cat-8", name: "Fresh Produce", slug: "fresh-produce", description: "Pineapples, matooke, passion fruits, and vegetables", display_order: 1 },
      { id: "sub-8-2", category_id: "cat-8", name: "Seeds", slug: "seeds", description: "Certified high-yield maize, beans, and vegetable seeds", display_order: 2 },
      { id: "sub-8-3", category_id: "cat-8", name: "Agricultural Products", slug: "agricultural-products", description: "Organic poultry feed, dairy minerals, and bio-fertilizers", display_order: 3 },
      { id: "sub-8-4", category_id: "cat-8", name: "Farm Equipment", slug: "farm-equipment", description: "Hand hoes, knapsack sprayers, drip kits, and silos", display_order: 4 },
      { id: "sub-8-5", category_id: "cat-8", name: "Processed Agricultural Products", slug: "processed-agricultural-products", description: "Soy flour, dried chili powder, and cassava starch", display_order: 5 },
    ],
  },
  {
    id: "cat-9",
    name: "Footwear",
    slug: "footwear",
    description: "Handcrafted Ugandan leather boots, sandals, formal shoes, and school shoes.",
    icon_name: "Footprints",
    display_order: 9,
    subcategories: [
      { id: "sub-9-1", category_id: "cat-9", name: "Men's Shoes", slug: "mens-shoes", description: "Ugandan handcrafted leather brogues and loafers", display_order: 1 },
      { id: "sub-9-2", category_id: "cat-9", name: "Women's Shoes", slug: "womens-shoes", description: "Kitenge-accented heels, flats, and casual shoes", display_order: 2 },
      { id: "sub-9-3", category_id: "cat-9", name: "Children's Shoes", slug: "childrens-shoes", description: "Durable school leather shoes and sandals", display_order: 3 },
      { id: "sub-9-4", category_id: "cat-9", name: "Sandals", slug: "sandals", description: "Traditional beaded Maasai/Ugandan leather slippers", display_order: 4 },
      { id: "sub-9-5", category_id: "cat-9", name: "Handmade Footwear", slug: "handmade-footwear", description: "Bespoke leather boots built for durability", display_order: 5 },
    ],
  },
  {
    id: "cat-10",
    name: "Books & Stationery",
    slug: "books-stationery",
    description: "Ugandan authors, school textbooks, handcrafted journals, and art supplies.",
    icon_name: "BookOpen",
    display_order: 10,
    subcategories: [
      { id: "sub-10-1", category_id: "cat-10", name: "Books", slug: "books", description: "Ugandan literature, history, poetry, and biographies", display_order: 1 },
      { id: "sub-10-2", category_id: "cat-10", name: "School Supplies", slug: "school-supplies", description: "Exercise books, mathematical sets, and geometry tools", display_order: 2 },
      { id: "sub-10-3", category_id: "cat-10", name: "Office Supplies", slug: "office-supplies", description: "Desktop organisers, Ugandan leather binders, and pens", display_order: 3 },
      { id: "sub-10-4", category_id: "cat-10", name: "Art Materials", slug: "art-materials", description: "Locally made clay, sketchpads, canvases, and pigments", display_order: 4 },
      { id: "sub-10-5", category_id: "cat-10", name: "Educational Materials", slug: "educational-materials", description: "Luganda/Runyakitara language cards and science kits", display_order: 5 },
    ],
  },
];

export const INITIAL_PLATFORM_SETTINGS: PlatformSettings = {
  default_commission_rate: 0.08,
  mtn_momo_enabled: true,
  airtel_money_enabled: true,
  cash_on_delivery_enabled: true,
  support_phone: "+256 700 123 456",
  support_whatsapp: "+256 700 123 456",
  support_email: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "",
  delivery_fees: {
    "Kampala": 5000,
    "Wakiso": 7000,
    "Mukono": 10000,
    "Jinja": 15000,
    "Entebbe": 8000,
    "Mbarara": 20000,
    "Gulu": 25000,
    "Mbale": 18000,
    "Masaka": 15000,
    "Fort Portal": 22000,
    "Arua": 30000,
    "Other Districts": 25000,
  },
};

export const UGANDA_REGIONS = [
  {
    name: "Central",
    districts: [
      "Kampala", "Wakiso", "Mukono", "Mpigi", "Luwero", "Masaka", "Entebbe",
      "Mityana", "Mubende", "Kayunga", "Butambala", "Gomba", "Buvuma", "Kalangala",
      "Kiboga", "Kyankwanzi", "Nakaseke", "Nakasongola", "Rakai", "Lyantonde",
      "Lwengo", "Bukomansimbi", "Kalungu", "Kyotera", "Kasanda"
    ]
  },
  {
    name: "Eastern",
    districts: [
      "Jinja", "Mbale", "Iganga", "Tororo", "Busia", "Soroti", "Bugiri",
      "Kamuli", "Mayuge", "Kapchorwa", "Kumi", "Pallisa", "Sironko", "Budaka",
      "Bududa", "Bukwo", "Butaleja", "Kaliro", "Manafwa", "Namutumba", "Ngora",
      "Serere", "Kibuku", "Bulambuli", "Buyende", "Luuka", "Namayingo", "Butebo",
      "Namisindwa", "Bugweri"
    ]
  },
  {
    name: "Western",
    districts: [
      "Mbarara", "Kasese", "Kabale", "Fort Portal", "Hoima", "Bushenyi", "Ntungamo",
      "Rukungiri", "Kisoro", "Ibanda", "Isingiro", "Kiruhura", "Masindi", "Kibaale",
      "Bundibugyo", "Kanungu", "Kamwenge", "Kyenjojo", "Buliisa", "Kiryandongo",
      "Kyegegwa", "Mitooma", "Rubirizi", "Sheema", "Buhweju", "Ntoroko", "Kagadi",
      "Kakumiro", "Rubanda", "Rukiga", "Bunyangabu", "Kikuube", "Kitagwenda", "Kazo",
      "Rwampara"
    ]
  },
  {
    name: "Northern",
    districts: [
      "Gulu", "Arua", "Lira", "Kitgum", "Pader", "Kotido", "Moroto", "Nebbi",
      "Yumbe", "Moyo", "Adjumani", "Apac", "Dokolo", "Amolatar", "Amuru", "Oyam",
      "Abim", "Kaabong", "Koboko", "Maracha", "Nakapiripirit", "Amudat", "Otuke",
      "Alebtong", "Agago", "Kole", "Lamwo", "Nwoya", "Zombo", "Napak", "Karenga",
      "Madi-Okollo", "Obongi", "Kwania", "Terego"
    ]
  }
];

export const UGANDAN_DISTRICTS = [
  ...new Set(UGANDA_REGIONS.flatMap((r) => r.districts))
].sort();
